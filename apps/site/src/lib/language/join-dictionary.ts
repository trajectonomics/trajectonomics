import { JOIN_PATH } from "../site"
import { ENGLISH_JOIN } from "./en-join"
import type { Language } from "./language"
import { THAI_JOIN } from "./th-join"

/** Every string the Join page shows, the same keys in every Language. */
export interface JoinDictionary {
	/** The document title: what a tab shows. The page is not indexed, so no search result reads it. */
	readonly documentTitle: string
	/** The page's one heading: the words OpenJot heads its join section with. */
	readonly heading: string
	/** How to open the invite link in OpenJot, in one sentence. */
	readonly openJotLead: string
	/** The line before the command: run it, then give it the link as one line. */
	readonly cliLead: string
	/** The command itself: the same in every Language, and the name is the reader's to replace. */
	readonly cliCommand: string
	/** What the command does with that line, and whose name it carries. */
	readonly cliNote: string
	/** What this page cannot do with the link: the assurance the page exists to make (#1518). */
	readonly privacy: string
}

/** The Join page's build path and words for one Language. */
export interface JoinLanguageEntry {
	readonly language: Language
	/** The Language's build path under `join/`, relative to the assets root. */
	readonly buildPath: string
	readonly dictionary: JoinDictionary
}

/** Every Language the Join page is built in. A further Language is one file and one entry here. */
export const JOIN_LANGUAGES: readonly JoinLanguageEntry[] = Object.freeze([THAI_JOIN, ENGLISH_JOIN])

/** The config entry of one Language's Join page. */
export function joinEntry(language: Language): JoinLanguageEntry {
	const entry = JOIN_LANGUAGES.find((candidate) => candidate.language === language)
	if (entry === undefined) throw new Error(`the Join page has no ${language} entry`)
	return entry
}

/** The Join page's words for one Language. */
export function joinDictionaryFor(language: Language): JoinDictionary {
	return joinEntry(language).dictionary
}

/** The built file the Join page is written to, relative to the assets root. */
export function joinBuildFile(language: Language): string {
	const { buildPath } = joinEntry(language)
	return buildPath === "" ? "join/index.html" : `${buildPath}/join/index.html`
}

/** The asset path the Join page is served from, relative to its origin. */
export function joinAssetPath(language: Language): string {
	const { buildPath } = joinEntry(language)
	return buildPath === "" ? JOIN_PATH : `/${buildPath}${JOIN_PATH}`
}
