import type { Language } from "../language/language"
import { dictionaryFor, localizedUrl } from "../language/languages"
import { OPENRETIRE_PATH } from "../site/openretire"
import { serializeStructuredData } from "./structured-data"
import { type SoftwareApplicationNode, softwareApplication } from "./structured-data-application"
import { type FaqPageNode, faqPageFrom } from "./structured-data-faq"
import { type OrganizationNode, organization } from "./structured-data-organization"

/** The vocabulary every block states its keys come from. */
const CONTEXT = "https://schema.org"

/** The name the application node gives the product the page is about. */
export const OPENRETIRE_APPLICATION_NAME = "OpenRetire"

/**
 * The OpenRetire page's Structured data: the Organization that publishes the page, the application
 * and its FAQ. The Site's WebSite node is the organisation home's, so a crawler reads one site name
 * (ADR 0045).
 */
export interface OpenRetireStructuredData {
	readonly "@context": string
	readonly "@graph": readonly [OrganizationNode, SoftwareApplicationNode, FaqPageNode]
}

/** One Language's OpenRetire page: the Organization, the application, and its FAQ. */
export function openRetireStructuredData(language: Language): OpenRetireStructuredData {
	const dictionary = dictionaryFor(language)
	return Object.freeze({
		"@context": CONTEXT,
		"@graph": Object.freeze([
			organization(),
			softwareApplication(
				language,
				localizedUrl(language, OPENRETIRE_PATH),
				dictionary.description,
				OPENRETIRE_APPLICATION_NAME,
			),
			faqPageFrom(
				language,
				localizedUrl(language, OPENRETIRE_PATH),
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
