import { absoluteOrgShareImageUrl, orgShareImageAlt } from "../social/share-advert"
import type { Language } from "./language"
import type { LanguagePage } from "./language-page"
import {
	CLEAN_URL,
	languageEntry,
	languageHomeFile,
	localizedPath,
	localizedUrl,
} from "./languages"
import { orgDictionaryFor } from "./org-dictionary"

/** One page's addresses in one Language: its English address, the path it is served at and its URL. */
export function addressesOf(
	language: Language,
	englishPath: string,
): Pick<LanguagePage, "englishAddress" | "address" | "absoluteUrl"> {
	return {
		englishAddress: englishPath,
		address: localizedPath(language, englishPath),
		absoluteUrl: localizedUrl(language, englishPath),
	}
}

/** The Site's organisation home in one Language. */
export function homePage(language: Language): LanguagePage {
	const entry = languageEntry(language)
	const dictionary = orgDictionaryFor(language)
	return Object.freeze({
		kind: "home",
		language,
		...addressesOf(language, CLEAN_URL),
		buildFile: languageHomeFile(language),
		documentTitle: dictionary.documentTitle,
		description: dictionary.description,
		locale: entry.locale,
		shareImageUrl: absoluteOrgShareImageUrl(language),
		shareImageAlt: orgShareImageAlt(language),
	})
}
