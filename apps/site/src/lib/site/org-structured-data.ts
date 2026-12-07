import type { Language } from "../language/language"
import { CLEAN_URL, localizedUrl } from "../language/languages"
import { SITE_BRAND_NAME } from "../site"
import { serializeStructuredData } from "./structured-data"
import { type OrganizationNode, organization } from "./structured-data-organization"
import { type WebsiteNode, websiteNode } from "./structured-data-website"

/** The vocabulary every block states its keys come from. */
const CONTEXT = "https://schema.org"

/**
 * The organisation home's Structured data: the Site itself and the Organization that publishes it.
 * A search engine reads a site's name from the WebSite node on its home page, and the products'
 * own pages carry their application nodes instead (ADR 0045).
 */
export interface OrgStructuredData {
	readonly "@context": string
	readonly "@graph": readonly [WebsiteNode, OrganizationNode]
}

/** One Language's organisation home: the Site at the one address, and its Organization. */
export function orgStructuredData(language: Language): OrgStructuredData {
	return Object.freeze({
		"@context": CONTEXT,
		"@graph": Object.freeze([
			websiteNode(language, localizedUrl(language, CLEAN_URL), SITE_BRAND_NAME),
			organization(),
		] as const),
	})
}

/** One Language's organisation home's Structured data, serialized for the `<script>` element. */
export function orgStructuredDataJson(language: Language): string {
	return serializeStructuredData(orgStructuredData(language))
}
