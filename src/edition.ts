/**
 * Edition gating.
 *
 * Gate edition-only code with the literal global, e.g.
 *
 *   if (__SIL_EDITION__ === 'full') { const ip = await import('./core/enrich/ip'); ... }
 *
 * Vite replaces __SIL_EDITION__ with a string literal, so the minifier drops the whole branch
 * (and the dynamic import with its datasets) from the lite build. Re-exported constants are
 * kept here for display only; do not use them for gating.
 */
export const EDITION = __SIL_EDITION__;
export const BUILD_INFO = __SIL_BUILD_INFO__;
