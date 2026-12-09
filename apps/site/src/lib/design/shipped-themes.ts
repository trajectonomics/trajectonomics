/**
 * The Theme the Site ships: the warm cream light Theme, in production, preview and development alike
 * ([ADR 0048](../../../docs/adr/0048-the-site-ships-a-warm-cream-light-theme.md), which supersedes
 * ADR 0043). The built-file guard accepts only pages that name it.
 */
export const SITE_THEME = "light"

/** Whether a name is the Theme the Site ships, so a page's `data-theme` may name it. */
export function isShippedTheme(name: string): boolean {
	return name === SITE_THEME
}
