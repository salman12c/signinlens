import { test as base, expect, type Page } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

export interface TrustRecorder {
  /** Every request the page made, excluding the page document itself and blob:/data: URLs. */
  egress: string[];
  /** CSP violations reported by the browser. */
  violations: string[];
  /** Storage APIs the page touched. */
  storage: () => Promise<string[]>;
}

/**
 * Wraps storage APIs before any page script runs so that any access is recorded. The CSP does
 * not cover storage, so this is how the tests prove nothing is persisted.
 */
const STORAGE_TRAP = () => {
  const hits: string[] = [];
  (window as unknown as { __silStorageHits: string[] }).__silStorageHits = hits;
  const trapGetter = (obj: object, prop: string, label: string) => {
    try {
      Object.defineProperty(obj, prop, {
        configurable: true,
        get() {
          hits.push(label);
          return undefined;
        },
        set() {
          hits.push(label);
        },
      });
    } catch {
      hits.push(`trap-failed:${label}`);
    }
  };
  trapGetter(window, 'localStorage', 'localStorage');
  trapGetter(window, 'sessionStorage', 'sessionStorage');
  trapGetter(window, 'indexedDB', 'indexedDB');
  trapGetter(window, 'caches', 'caches');
  trapGetter(Document.prototype, 'cookie', 'document.cookie');
  trapGetter(Navigator.prototype, 'serviceWorker', 'navigator.serviceWorker');
  document.addEventListener('securitypolicyviolation', (e) => {
    (window as unknown as { __silCsp: string[] }).__silCsp ??= [];
    (window as unknown as { __silCsp: string[] }).__silCsp.push(
      `${e.violatedDirective} ${e.blockedURI}`,
    );
  });
};

export const test = base.extend<{ trust: TrustRecorder; openApp: () => Promise<void> }>({
  trust: async ({ page }, use) => {
    await page.addInitScript(STORAGE_TRAP);
    const egress: string[] = [];
    const violations: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (url.startsWith('blob:') || url.startsWith('data:')) return;
      if (req.isNavigationRequest() && req.frame() === page.mainFrame()) return;
      egress.push(`${req.method()} ${url}`);
    });
    page.on('console', (msg) => {
      if (/Content Security Policy/i.test(msg.text())) violations.push(msg.text());
    });
    await use({
      egress,
      violations,
      storage: () =>
        page.evaluate(
          () => (window as unknown as { __silStorageHits?: string[] }).__silStorageHits ?? [],
        ),
    });
    const cspEvents = await page
      .evaluate(() => (window as unknown as { __silCsp?: string[] }).__silCsp ?? [])
      .catch(() => [] as string[]);
    violations.push(...cspEvents);
  },
  openApp: async ({ page }, use, testInfo) => {
    const { edition, transport } = testInfo.project.metadata as {
      edition: string;
      transport: string;
    };
    await use(async () => {
      const target =
        transport === 'file'
          ? pathToFileURL(resolve(`dist/${edition}/index.html`)).href
          : (testInfo.project.use.baseURL as string);
      await page.goto(target);
    });
  },
});

export async function workerReady(page: Page) {
  await expect(page.getByTestId('worker-status')).toHaveText('ready', { timeout: 10_000 });
}

export { expect };
