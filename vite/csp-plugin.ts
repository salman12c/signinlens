import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

/**
 * The Content-Security-Policy every SignInLens build ships with. Script and style sources are
 * filled in with exact SHA-256 hashes of the inlined code; nothing else may run or load.
 *
 * - connect-src 'none'  → the browser itself blocks fetch, XHR, WebSocket, EventSource, beacons.
 * - worker-src blob:    → only the inlined parsing worker (created from a Blob URL) may start.
 *                         Blob workers inherit this policy, so the worker cannot connect either.
 * - img-src/font-src data: → no remote images or fonts.
 * - form-action/base-uri 'none' → no form posts, no base-URL hijacking.
 *
 * A <meta> CSP cannot express frame-ancestors, report-uri or sandbox; see SECURITY.md.
 */
export function buildCsp(scriptHashes: string[], styleHashes: string[]): string {
  const src = (hashes: string[]) =>
    hashes.length ? hashes.map((h) => `'sha256-${h}'`).join(' ') : "'none'";
  return [
    "default-src 'none'",
    `script-src ${src(scriptHashes)}`,
    `style-src ${src(styleHashes)}`,
    'img-src data:',
    'font-src data:',
    'worker-src blob:',
    "connect-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join('; ');
}

export function sha256Base64(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('base64');
}

const INLINE_SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
const INLINE_STYLE = /<style\b([^>]*)>([\s\S]*?)<\/style>/gi;

/** Hash every inline <script>/<style> and inject the CSP <meta> as the first child of <head>. */
export function injectCsp(html: string): { html: string; csp: string } {
  if (/<meta[^>]+http-equiv=["']?content-security-policy/i.test(html)) {
    throw new Error('csp-plugin: index.html already contains a CSP meta tag; remove it.');
  }
  // Anything still loaded from a URL means inlining failed or someone added an external
  // resource. Either would break the single-file, zero-egress promise, so fail the build.
  // The one exception is a tab icon whose href is an inline data: URL.
  const inlineIcon = (tag: string) =>
    /\brel=["']?icon\b/i.test(tag) && /\bhref=["']?data:/i.test(tag);
  const external =
    html.match(/<script\b[^>]*\bsrc=/i)?.[0] ??
    (html.match(/<link\b[^>]*>/gi) ?? []).find(
      (tag) => /\brel=["']?(stylesheet|modulepreload|preload|icon)/i.test(tag) && !inlineIcon(tag),
    );
  if (external) {
    throw new Error(`csp-plugin: external resource left in HTML: ${external}`);
  }
  if (/\son[a-z]+\s*=/i.test(html.replace(INLINE_SCRIPT, '').replace(INLINE_STYLE, ''))) {
    throw new Error('csp-plugin: inline event handler attribute found; these cannot be hashed.');
  }

  const scriptHashes = [...html.matchAll(INLINE_SCRIPT)].map((m) => sha256Base64(m[2] ?? ''));
  const styleHashes = [...html.matchAll(INLINE_STYLE)].map((m) => sha256Base64(m[2] ?? ''));
  const csp = buildCsp([...new Set(scriptHashes)], [...new Set(styleHashes)]);

  const meta = `<meta http-equiv="Content-Security-Policy" content="${csp}">`;
  const headOpen = /<head\b[^>]*>/i.exec(html);
  if (!headOpen) throw new Error('csp-plugin: no <head> element found.');
  const at = headOpen.index + headOpen[0].length;
  return { html: html.slice(0, at) + meta + html.slice(at), csp };
}

/**
 * Runs after vite-plugin-singlefile (same `post` order, later in the plugin list), so it sees
 * the final inlined HTML and hashes exactly the bytes the browser will execute.
 */
export function cspPlugin(): Plugin {
  return {
    name: 'signinlens:csp',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const htmlFiles = Object.values(bundle).filter((f) => f.fileName.endsWith('.html'));
        if (htmlFiles.length !== 1) {
          this.error(`csp-plugin: expected exactly one HTML file, found ${htmlFiles.length}`);
        }
        const others = Object.keys(bundle).filter((f) => !f.endsWith('.html'));
        if (others.length) {
          this.error(`csp-plugin: build emitted files besides index.html: ${others.join(', ')}`);
        }
        const file = htmlFiles[0]!;
        if (file.type !== 'asset') this.error('csp-plugin: HTML output is not an asset');
        const source =
          typeof file.source === 'string' ? file.source : new TextDecoder().decode(file.source);
        const { html, csp } = injectCsp(source);
        file.source = html;
        this.info(`CSP: ${csp.length > 160 ? csp.slice(0, 160) + '…' : csp}`);
      },
    },
  };
}
