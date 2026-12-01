import { SITE_THEME } from "./shipped-themes"
import type { DesignTokens } from "./tokens"

/** The Semantic Token Role the browser's own bar carries: the surface behind the fixed header. */
const BAR_ROLE = "background"

/** One browser bar paint: the shipped Theme it is read from, and its colour. */
export interface ThemePaint {
	/** The one Theme every build ships. */
	readonly theme: string
	/** The published colour of the Theme's `background` role. */
	readonly colour: string
}

/** The one paint every page writes, at the shipped Theme's published `background` colour. */
export function themePaint(tokens: DesignTokens): ThemePaint | undefined {
	const theme = tokens.themes.find((published) => published.name === SITE_THEME)
	const colour = theme?.colours[BAR_ROLE]
	if (colour === undefined) return undefined
	return Object.freeze({ theme: SITE_THEME, colour })
}
