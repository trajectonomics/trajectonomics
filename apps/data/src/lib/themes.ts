/** The kind of build the Theme is resolved for: only production forces one. */
export type BuildMode = "production" | "preview" | "development"

/** The mode a layout assumes when nothing says otherwise: the strictest, as the Site does. */
export const DEFAULT_BUILD_MODE: BuildMode = "production"

const BUILD_MODES: readonly BuildMode[] = Object.freeze(["production", "preview", "development"])

/** The Build Mode a name stands for; an absent or unknown name means `production`. */
export function buildMode(name: string | undefined): BuildMode {
	return BUILD_MODES.find((mode) => mode === name) ?? DEFAULT_BUILD_MODE
}

/** The Themes a preview build ships, in fallback order: the device chooses between them. */
export const PREVIEW_THEMES = Object.freeze(["light", "dark"] as const)

/** One Theme the data site ships. */
export type Theme = (typeof PREVIEW_THEMES)[number]

/** The one Theme a production build forces on every visitor, whatever the device asks for. */
export const PRODUCTION_THEME: Theme = "dark"

/** The one Theme a production build ships. */
const PRODUCTION_THEMES: readonly [Theme] = Object.freeze([PRODUCTION_THEME] as const)

/**
 * The Themes one build ships, and always at least one: a production build forces the dark Theme
 * (Site ADR 0016), every other build follows the device so the light Theme stays capturable.
 */
export function shippedThemes(mode: BuildMode): readonly [Theme, ...Theme[]] {
	return mode === "production" ? PRODUCTION_THEMES : PREVIEW_THEMES
}

/** The Theme a page falls back to, which is the first one the build ships. */
export function fallbackTheme(mode: BuildMode): Theme {
	return shippedThemes(mode)[0]
}

/**
 * The inline script that lets the device choose between the Themes a build ships, or `undefined`
 * when one Theme paints every device, so no script decides the Theme at runtime (Site ADR 0016).
 */
export function themeScript(themes: readonly Theme[]): string | undefined {
	if (themes.length < 2) return undefined
	const shipped = JSON.stringify(themes)
	return [
		"(() => {",
		`\tconst shipped = ${shipped}`,
		'\tconst asked = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"',
		'\tdocument.documentElement.setAttribute("data-theme", shipped.includes(asked) ? asked : shipped[0])',
		"})()",
	].join("\n")
}
