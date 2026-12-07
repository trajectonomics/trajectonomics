import type { Language } from "../language/language"
import { languageEntry } from "../language/languages"
import type { OrgDictionary } from "../language/org-dictionary"
import type { ShareLockup } from "./lockup"
import { orgShareImagePath } from "./share-advert"
import type { ShareColours } from "./share-colours"
import { composeShareImage, HOST, type ShareImage } from "./share-compose"

/** Everything the organisation card is composed from: its words, its colours and the lockup. */
export interface OrgShareImageInput {
	readonly language: Language
	readonly dictionary: OrgDictionary
	readonly colours: ShareColours
	readonly lockup: ShareLockup
}

/**
 * The organisation home's card: the headline, set on the same two lines the hero breaks it into,
 * under the Site's own lockup and host. It is the text-only composition the OpenJot card uses, so the
 * card states the goal rather than one product's chart (ADR 0045).
 */
export function orgShareImage(input: OrgShareImageInput): ShareImage {
	return composeShareImage({
		language: input.language,
		languageName: languageEntry(input.language).dictionary.languageName,
		statement: `${input.dictionary.heroHeadingPrefix}\n${input.dictionary.heroHeadingAccent}`,
		path: orgShareImagePath(input.language),
		host: HOST,
		colours: input.colours,
		lockup: input.lockup,
	})
}
