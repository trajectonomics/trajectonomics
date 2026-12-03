/**
 * The OpenRetire page's one address on the Site: its own build serves it in the resolved Language,
 * and the site's home and header link it (ADR 0045).
 */
export const OPENRETIRE_PATH = "/openretire/"

/**
 * That address on the Site's own origin: every canonical, `og:url` and Sitemap entry names it. The
 * origin is written out rather than imported from `../site`, because `site.ts` re-exports this file.
 */
export const ABSOLUTE_OPENRETIRE_URL = `https://trajectonomics.com${OPENRETIRE_PATH}`
