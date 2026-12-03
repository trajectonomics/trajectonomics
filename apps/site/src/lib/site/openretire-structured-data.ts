import type { Language } from "../language/language"
import { dictionaryFor } from "../language/languages"
import { ABSOLUTE_OPENRETIRE_URL } from "../site/openretire"
import { serializeStructuredData } from "./structured-data"
import { type SoftwareApplicationNode, softwareApplication } from "./structured-data-application"
import { type FaqPageNode, faqPageFrom } from "./structured-data-faq"
import {
	ORGANIZATION_ID,
	type OrganizationNode,
	organization,
} from "./structured-data-organization"

/** The vocabulary every block states its keys come from. */
const CONTEXT = "https://schema.org"

/** The name the application node gives the product the page is about. */
export const OPENRETIRE_APPLICATION_NAME = "OpenRetire"

/** The WebSite node: the OpenRetire page as a site, at its one address, in its Language. */
export interface OpenRetireWebSiteNode {
	readonly "@type": "WebSite"
	readonly "@id": string
	readonly url: string
	readonly name: string
	readonly description: string
	readonly inLanguage: Language
	readonly publisher: { readonly "@id": string }
}

/** The OpenRetire page's Structured data: the page, the Organization, the application and its FAQ. */
export interface OpenRetireStructuredData {
	readonly "@context": string
	readonly "@graph": readonly [
		OpenRetireWebSiteNode,
		OrganizationNode,
		SoftwareApplicationNode,
		FaqPageNode,
	]
}

/** The page's WebSite node: its URL, the Language it speaks and who publishes it. */
function website(language: Language): OpenRetireWebSiteNode {
	return Object.freeze({
		"@type": "WebSite",
		"@id": `${ABSOLUTE_OPENRETIRE_URL}#website`,
		url: ABSOLUTE_OPENRETIRE_URL,
		name: OPENRETIRE_APPLICATION_NAME,
		description: dictionaryFor(language).description,
		inLanguage: language,
		publisher: Object.freeze({ "@id": ORGANIZATION_ID }),
	})
}

/** One Language's OpenRetire page: its WebSite, the Organization, the application, and its FAQ. */
export function openRetireStructuredData(language: Language): OpenRetireStructuredData {
	const dictionary = dictionaryFor(language)
	return Object.freeze({
		"@context": CONTEXT,
		"@graph": Object.freeze([
			website(language),
			organization(),
			softwareApplication(
				language,
				ABSOLUTE_OPENRETIRE_URL,
				dictionary.description,
				OPENRETIRE_APPLICATION_NAME,
			),
			faqPageFrom(
				language,
				ABSOLUTE_OPENRETIRE_URL,
				dictionary.faqQuestions,
				dictionary.faqAnswers,
			),
		] as const),
	})
}

/** One Language's OpenRetire page's Structured data, serialized for the `<script>` element. */
export function openRetireStructuredDataJson(language: Language): string {
	return serializeStructuredData(openRetireStructuredData(language))
}
