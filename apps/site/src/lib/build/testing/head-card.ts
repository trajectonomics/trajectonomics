import type { Language } from "../../language/language"
import {
	languageEntry,
	localizedUrl,
	otherLanguages,
	pageAlternates,
} from "../../language/languages"
import { SITE_BRAND_NAME } from "../../site"
import { SHARE_IMAGE_HEIGHT, SHARE_IMAGE_WIDTH } from "../../social/layout"

/** One page's head parts a card needs: its title, summary, English address, card and Language. */
export interface HeadParts {
	readonly language: Language
	readonly title: string
	readonly description: string
	readonly english: string
	readonly image: string
	readonly imageAlt: string
}

/** The Social card every Language page must carry, as the build writes it. */
export function cardOf(parts: HeadParts): readonly string[] {
	const entry = languageEntry(parts.language)
	return [
		`<meta property="og:title" content="${parts.title}">`,
		`<meta property="og:description" content="${parts.description}">`,
		`<meta property="og:url" content="${localizedUrl(parts.language, parts.english)}">`,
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

/** Every copy of a page names each Language's copy and `x-default` at the English one (ADR 0047). */
export function alternatesOf(english: string): string {
	return pageAlternates(english)
		.map(
			(alternate) =>
				`<link rel="alternate" hreflang="${alternate.hreflang}" href="${alternate.href}">`,
		)
		.join("")
}
