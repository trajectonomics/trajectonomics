import { themePaint } from "../../design/theme-paint"
import type { Language } from "../../language/language"
import {
	ABSOLUTE_CLEAN_URL,
	dictionaryFor,
	languageEntry,
	otherLanguages,
} from "../../language/languages"
import { orgDictionaryFor } from "../../language/org-dictionary"
import { SITE_BRAND_NAME } from "../../site"
import { ABSOLUTE_OPENRETIRE_URL } from "../../site/openretire"
import { openRetireStructuredDataJson } from "../../site/openretire-structured-data"
import { orgStructuredDataJson } from "../../site/org-structured-data"
import { SHARE_IMAGE_HEIGHT, SHARE_IMAGE_WIDTH } from "../../social/layout"
import {
	absoluteOrgShareImageUrl,
	absoluteShareImageUrl,
	orgShareImageAlt,
	shareImageAlt,
} from "../../social/share-advert"
import { TEST_TOKENS } from "../test-page"

/** One page's head parts a card needs: its title, summary, address, card and Language. */
interface HeadParts {
	readonly language: Language
	readonly title: string
	readonly description: string
	readonly address: string
	readonly image: string
	readonly imageAlt: string
}

/** The Social card every Language page must carry, as the build writes it. */
function cardOf(parts: HeadParts): readonly string[] {
	const entry = languageEntry(parts.language)
	return [
		`<meta property="og:title" content="${parts.title}">`,
		`<meta property="og:description" content="${parts.description}">`,
		`<meta property="og:url" content="${parts.address}">`,
		`<meta property="og:locale" content="${entry.locale}">`,
		...otherLanguages(parts.language).map(
			(other) => `<meta property="og:locale:alternate" content="${other.locale}">`,
		),
		'<meta property="og:type" content="website">',
		`<meta property="og:site_name" content="${SITE_BRAND_NAME}">`,
		`<meta property="og:image" content="${parts.image}">`,
		`<meta property="og:image:width" content="${SHARE_IMAGE_WIDTH}">`,
		`<meta property="og:image:height" content="${SHARE_IMAGE_HEIGHT}">`,
		'<meta property="og:image:type" content="image/png">',
		`<meta property="og:image:alt" content="${parts.imageAlt}">`,
		'<meta name="twitter:card" content="summary_large_image">',
		`<meta name="twitter:image" content="${parts.image}">`,
	]
}

/** The advertised alternate every page carries: `x-default` at the page's one address. */
function alternateOf(address: string): string {
	return `<link rel="alternate" hreflang="x-default" href="${address}">`
}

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
		`<link rel="canonical" href="${parts.address}">`,
		alternateOf(parts.address),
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
			address: ABSOLUTE_CLEAN_URL,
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
			address: ABSOLUTE_OPENRETIRE_URL,
			image: absoluteShareImageUrl(language),
			imageAlt: shareImageAlt(dictionary),
		},
		openRetireStructuredDataJson(language),
	)
}
