/**
 * The one Theme the Site ships, in every build and on every device: production, preview and
 * development all paint dark ([ADR 0043](../../../docs/adr/0043-the-site-ships-the-dark-theme-only.md)).
 */
export const SITE_THEME = "dark"

/** Whether a name is the Theme the Site ships, so a page's `data-theme` may name it. */
export function isShippedTheme(name: string): boolean {
	return name === SITE_THEME
}
