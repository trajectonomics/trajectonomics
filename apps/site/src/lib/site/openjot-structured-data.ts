import type { Language } from "../language/language"
import { localizedUrl } from "../language/languages"
import { openJotDictionaryFor } from "../language/openjot-dictionary"
import { OPENJOT_PATH } from "../site/openjot"
import { type MobileApplicationNode, openJotApplication } from "./openjot-application"
import { serializeStructuredData } from "./structured-data"
import { type FaqPageNode, faqPageFrom } from "./structured-data-faq"
import {
	ORGANIZATION_ID,
	type OrganizationNode,
	organization,
} from "./structured-data-organization"

/** The vocabulary every block states its keys come from. */
const CONTEXT = "https://schema.org"

/** The WebSite node: the OpenJot page as a site, at its URL in the Language, in that Language. */
export interface OpenJotWebSiteNode {
	readonly "@type": "WebSite"
	readonly "@id": string
	readonly url: string
	readonly name: string
	readonly description: string
	readonly inLanguage: Language
	readonly publisher: { readonly "@id": string }
}

/** The OpenJot page's Structured data: the page, the Organization that publishes it, the app and its FAQ. */
export interface OpenJotStructuredData {
	readonly "@context": string
	readonly "@graph": readonly [
		OpenJotWebSiteNode,
		OrganizationNode,
		MobileApplicationNode,
		FaqPageNode,
	]
}

/** The page's WebSite node: its URL in the Language, the Language it speaks and who publishes it. */
function website(language: Language): OpenJotWebSiteNode {
	const url = localizedUrl(language, OPENJOT_PATH)
	return Object.freeze({
		"@type": "WebSite",
		"@id": `${url}#website`,
		url,
		name: "OpenJot",
		description: openJotDictionaryFor(language).description,
		inLanguage: language,
		publisher: Object.freeze({ "@id": ORGANIZATION_ID }),
	})
}

/** One Language's OpenJot page: its WebSite, the Organization, the app, and the FAQ the page shows. */
export function openJotStructuredData(language: Language): OpenJotStructuredData {
	const dictionary = openJotDictionaryFor(language)
	return Object.freeze({
		"@context": CONTEXT,
		"@graph": Object.freeze([
			website(language),
			organization(),
			openJotApplication(language),
			faqPageFrom(
				language,
				localizedUrl(language, OPENJOT_PATH),
				dictionary.faqQuestions,
				dictionary.faqAnswers,
			),
		] as const),
	})
}

/** One Language's OpenJot page's Structured data, serialized for the `<script>` element that carries it. */
export function openJotStructuredDataJson(language: Language): string {
	return serializeStructuredData(openJotStructuredData(language))
}
