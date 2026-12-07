/**
 * The Theme this cream demo ships. Production, preview and development paint dark
 * ([ADR 0043](../../../docs/adr/0043-the-site-ships-the-dark-theme-only.md)); this throwaway
 * build paints the warm light Theme instead, so the built-file guard accepts light pages.
 */
export const SITE_THEME = "light"

/** Whether a name is the Theme the Site ships, so a page's `data-theme` may name it. */
export function isShippedTheme(name: string): boolean {
	return name === SITE_THEME
}
