import { themePaint } from "../../design/theme-paint"
import type { Language } from "../../language/language"
import { CLEAN_URL, dictionaryFor, localizedUrl } from "../../language/languages"
import { orgDictionaryFor } from "../../language/org-dictionary"
import { OPENRETIRE_PATH } from "../../site/openretire"
import { openRetireStructuredDataJson } from "../../site/openretire-structured-data"
import { orgStructuredDataJson } from "../../site/org-structured-data"
import {
	absoluteOrgShareImageUrl,
	absoluteShareImageUrl,
	orgShareImageAlt,
	shareImageAlt,
} from "../../social/share-advert"
import { TEST_TOKENS } from "../test-page"
import { alternatesOf, cardOf, type HeadParts } from "./head-card"

/** The browser bar paints the one Theme the Site ships, with no device query. */
const PAINT = themePaint(TEST_TOKENS)
const PAINTS = PAINT === undefined ? [] : [`<meta name="theme-color" content="${PAINT.colour}">`]

/** A page's head, from the parts every indexed page states. */
function head(language: Language, parts: Omit<HeadParts, "language">, block: string): string {
	return [
		`<title>${parts.title}</title>`,
		`<meta name="description" content="${parts.description}">`,
		...PAINTS,
		...cardOf({ language, ...parts }),
		`<link rel="canonical" href="${localizedUrl(language, parts.english)}">`,
		alternatesOf(parts.english),
		`<script type="application/ld+json">${block}</script>`,
	].join("")
}

/** The head one Language's organisation home must carry: its title, summary and Organization. */
export function headOf(language: Language): string {
	const dictionary = orgDictionaryFor(language)
	return head(
		language,
		{
			title: dictionary.documentTitle,
			description: dictionary.description,
			english: CLEAN_URL,
			image: absoluteOrgShareImageUrl(language),
			imageAlt: orgShareImageAlt(language),
		},
		orgStructuredDataJson(language),
	)
}

/** The head one Language's OpenRetire page must carry: its title, summary, chart card and block. */
export function openRetireHeadOf(language: Language): string {
	const dictionary = dictionaryFor(language)
	return head(
		language,
		{
			title: dictionary.documentTitle,
			description: dictionary.description,
			english: OPENRETIRE_PATH,
			image: absoluteShareImageUrl(language),
			imageAlt: shareImageAlt(dictionary),
		},
		openRetireStructuredDataJson(language),
	)
}
