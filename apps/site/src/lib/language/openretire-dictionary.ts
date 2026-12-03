import { OPENRETIRE_PATH } from "../site/openretire"
import type { Language } from "./language"
import { dictionaryFor, LANGUAGES, languageEntry } from "./languages"

export { OPENRETIRE_PATH }

/** The OpenRetire page's words for one Language: the product's own Dictionary. */
export function openRetireDictionaryFor(language: Language): ReturnType<typeof dictionaryFor> {
	return dictionaryFor(language)
}

/** The built file the OpenRetire page is written to, relative to the assets root. */
export function openRetireBuildFile(language: Language): string {
	const { buildPath } = languageEntry(language)
	return buildPath === "" ? "openretire/index.html" : `${buildPath}/openretire/index.html`
}

/** The asset path the Worker fetches the OpenRetire page from, relative to its origin. */
export function openRetireAssetPath(language: Language): string {
	const { buildPath } = languageEntry(language)
	return buildPath === "" ? OPENRETIRE_PATH : `/${buildPath}${OPENRETIRE_PATH}`
}

/** Every Language the OpenRetire page is built in. */
export const OPENRETIRE_LANGUAGES = Object.freeze(
	LANGUAGES.map((entry) => ({ language: entry.language, buildPath: entry.buildPath })),
)
