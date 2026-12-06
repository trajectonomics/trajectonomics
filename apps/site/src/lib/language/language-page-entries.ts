import { ABSOLUTE_OPENJOT_URL, OPENJOT_PATH } from "../site/openjot"
import { ABSOLUTE_OPENRETIRE_URL, OPENRETIRE_PATH } from "../site/openretire"
import { ABSOLUTE_PLATFORM_URL, PLATFORM_PATH } from "../site/platform"
import { ABSOLUTE_SYNC_URL, SYNC_PATH } from "../site/sync"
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
import { ABSOLUTE_CLEAN_URL, CLEAN_URL, languageEntry, languageHomeFile } from "./languages"
import { openJotBuildFile, openJotDictionaryFor } from "./openjot-dictionary"
import { openRetireBuildFile, openRetireDictionaryFor } from "./openretire-dictionary"
import { orgDictionaryFor } from "./org-dictionary"
import { platformBuildFile, platformDictionaryFor } from "./platform-dictionary"
import { syncBuildFile, syncDictionaryFor } from "./sync-dictionary"

/** The Site's organisation home in one Language. */
export function homePage(language: Language): LanguagePage {
	const entry = languageEntry(language)
	const dictionary = orgDictionaryFor(language)
	return Object.freeze({
		kind: "home",
		language,
		address: CLEAN_URL,
		absoluteUrl: ABSOLUTE_CLEAN_URL,
		buildFile: languageHomeFile(language),
		documentTitle: dictionary.documentTitle,
		description: dictionary.description,
		locale: entry.locale,
		shareImageUrl: absoluteOrgShareImageUrl(language),
		shareImageAlt: orgShareImageAlt(language),
	})
}

/** The OpenRetire page in one Language: the product's own words and the home's chart card. */
export function openRetirePage(language: Language): LanguagePage {
	const dictionary = openRetireDictionaryFor(language)
	return Object.freeze({
		kind: "openretire",
		language,
		address: OPENRETIRE_PATH,
		absoluteUrl: ABSOLUTE_OPENRETIRE_URL,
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
		address: OPENJOT_PATH,
		absoluteUrl: ABSOLUTE_OPENJOT_URL,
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
		address: SYNC_PATH,
		absoluteUrl: ABSOLUTE_SYNC_URL,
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
		address: PLATFORM_PATH,
		absoluteUrl: ABSOLUTE_PLATFORM_URL,
		buildFile: platformBuildFile(language),
		documentTitle: dictionary.documentTitle,
		description: dictionary.description,
		locale: languageEntry(language).locale,
		shareImageUrl: absoluteOrgShareImageUrl(language),
		shareImageAlt: orgShareImageAlt(language),
	})
}
