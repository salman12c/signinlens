import { describe, expect, it } from 'vitest';
import { buildCsp, injectCsp, sha256Base64 } from './csp-plugin.ts';

const page = (body: string) =>
  `<!doctype html><html><head><title>x</title><script type="module">console.log(1)</script><style>a{}</style></head><body>${body}</body></html>`;

describe('csp plugin', () => {
  it('hashes inline scripts and styles exactly', () => {
    const { html, csp } = injectCsp(page(''));
    expect(csp).toContain(`'sha256-${sha256Base64('console.log(1)')}'`);
    expect(csp).toContain(`style-src 'sha256-${sha256Base64('a{}')}'`);
    expect(csp).toContain("connect-src 'none'");
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
    // The meta tag must come before any script so it governs them.
    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<script'));
  });

  it('rejects external scripts and stylesheets', () => {
    expect(() => injectCsp(page('<script src="https://cdn.example/x.js"></script>'))).toThrow(
      /external/,
    );
    expect(() => injectCsp(page('<link rel="stylesheet" href="x.css">'))).toThrow(/external/);
  });

  it('allows a tab icon only as an inline data: URL', () => {
    expect(() => injectCsp(page('<link rel="icon" href="/favicon.ico">'))).toThrow(/external/);
    expect(() => injectCsp(page('<link rel="icon" href="https://cdn.example/i.png">'))).toThrow(
      /external/,
    );
    expect(() =>
      injectCsp(
        page('<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg/%3E">'),
      ),
    ).not.toThrow();
  });

  it('rejects inline event handlers', () => {
    expect(() => injectCsp(page('<button onclick="x()">x</button>'))).toThrow(/event handler/);
  });

  it('rejects a second CSP meta', () => {
    const html = page('').replace(
      '<head>',
      '<head><meta http-equiv="Content-Security-Policy" content="x">',
    );
    expect(() => injectCsp(html)).toThrow(/already/);
  });

  it("uses 'none' when there is nothing to hash", () => {
    expect(buildCsp([], [])).toContain("script-src 'none'");
  });
});
