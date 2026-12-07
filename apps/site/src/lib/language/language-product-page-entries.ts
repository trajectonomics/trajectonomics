import { OPENJOT_PATH } from "../site/openjot"
import { OPENRETIRE_PATH } from "../site/openretire"
import { PLATFORM_PATH } from "../site/platform"
import { SYNC_PATH } from "../site/sync"
import {
	absoluteOpenJotShareImageUrl,
	absoluteOrgShareImageUrl,
	absoluteShareImageUrl,
	absoluteSyncShareImageUrl,
	openJotShareImageAlt,
	orgShareImageAlt,
	shareImageAlt,
	syncShareImageAlt,
} from "../social/share-advert"
import type { Language } from "./language"
import type { LanguagePage } from "./language-page"
import { addressesOf } from "./language-page-entries"
import { languageEntry } from "./languages"
import { openJotBuildFile, openJotDictionaryFor } from "./openjot-dictionary"
import { openRetireBuildFile, openRetireDictionaryFor } from "./openretire-dictionary"
import { platformBuildFile, platformDictionaryFor } from "./platform-dictionary"
import { syncBuildFile, syncDictionaryFor } from "./sync-dictionary"

/** The OpenRetire page in one Language: the product's own words and the home's chart card. */
export function openRetirePage(language: Language): LanguagePage {
	const dictionary = openRetireDictionaryFor(language)
	return Object.freeze({
		kind: "openretire",
		language,
		...addressesOf(language, OPENRETIRE_PATH),
		buildFile: openRetireBuildFile(language),
		documentTitle: dictionary.documentTitle,
		description: dictionary.description,
		locale: languageEntry(language).locale,
		shareImageUrl: absoluteShareImageUrl(language),
		shareImageAlt: shareImageAlt(dictionary),
	})
}

/** The OpenJot page in one Language. */
export function openJotPage(language: Language): LanguagePage {
	const dictionary = openJotDictionaryFor(language)
	return Object.freeze({
		kind: "openjot",
		language,
		...addressesOf(language, OPENJOT_PATH),
		buildFile: openJotBuildFile(language),
		documentTitle: dictionary.documentTitle,
		description: dictionary.description,
		locale: languageEntry(language).locale,
		shareImageUrl: absoluteOpenJotShareImageUrl(language),
		shareImageAlt: openJotShareImageAlt(language),
	})
}

/** The Sync page in one Language. */
export function syncPage(language: Language): LanguagePage {
	const dictionary = syncDictionaryFor(language)
	return Object.freeze({
		kind: "sync",
		language,
		...addressesOf(language, SYNC_PATH),
		buildFile: syncBuildFile(language),
		documentTitle: dictionary.documentTitle,
		description: dictionary.description,
		locale: languageEntry(language).locale,
		shareImageUrl: absoluteSyncShareImageUrl(language),
		shareImageAlt: syncShareImageAlt(language),
	})
}

/** The Platform page in one Language: what each app sends, the platform, and self-hosting. */
export function platformPage(language: Language): LanguagePage {
	const dictionary = platformDictionaryFor(language)
	return Object.freeze({
		kind: "platform",
		language,
		...addressesOf(language, PLATFORM_PATH),
		buildFile: platformBuildFile(language),
		documentTitle: dictionary.documentTitle,
		description: dictionary.description,
		locale: languageEntry(language).locale,
		shareImageUrl: absoluteOrgShareImageUrl(language),
		shareImageAlt: orgShareImageAlt(language),
	})
}
