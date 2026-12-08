/**
 * The one Theme the Docs Portal ships: the warm cream light Theme (ADR 0020, the Site's ADR 0048). Every
 * build writes `data-theme="light"`, and the browser's bar takes its colour from this Theme.
 */
export const SHIPPED_THEME = "light"

/** One published Theme block, `[data-theme="<name>"] { ... }`, as the brand's prebuilt CSS writes it. */
const THEME_BLOCK = /\[data-theme=["']?([\w-]+)["']?\]\s*\{([^}]*)\}/g

/** The Semantic Token Role the browser's bar carries: the surface behind the fixed header. */
const BAR_ROLE = /--ds-color-background\s*:\s*([^;}]+)/

/**
 * The colour the named Theme's `background` role publishes, as the CSS writes it, or `undefined` when the
 * CSS defines no such role. The page's `theme-color` takes this value, so no colour literal lives in the
 * Docs Portal.
 */
export function themeBackground(css: string, theme: string = SHIPPED_THEME): string | undefined {
	for (const block of css.matchAll(THEME_BLOCK)) {
		if (block[1] !== theme) continue
		const colour = BAR_ROLE.exec(block[2] ?? "")?.[1]?.trim()
		if (colour !== undefined && colour.length > 0) return colour
	}
	return undefined
}
