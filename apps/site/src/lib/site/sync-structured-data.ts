import type { Language } from "../language/language"
import { syncDictionaryFor } from "../language/sync-dictionary"
import { ABSOLUTE_SYNC_URL } from "../site/sync"
import { serializeStructuredData } from "./structured-data"
import { type SoftwareApplicationNode, softwareApplication } from "./structured-data-application"
import {
	ORGANIZATION_ID,
	type OrganizationNode,
	organization,
} from "./structured-data-organization"

/** The vocabulary every block states its keys come from. */
const CONTEXT = "https://schema.org"

/** The WebSite node: the Sync page as a site, at its one address, in its Language. */
export interface SyncWebSiteNode {
	readonly "@type": "WebSite"
	readonly "@id": string
	readonly url: string
	readonly name: string
	readonly description: string
	readonly inLanguage: Language
	readonly publisher: { readonly "@id": string }
}

/** The Sync page's Structured data: the page, the Organization that publishes it, and OpenRetire. */
export interface SyncStructuredData {
	readonly "@context": string
	readonly "@graph": readonly [SyncWebSiteNode, OrganizationNode, SoftwareApplicationNode]
}

/** The page's WebSite node: its URL, the Language it speaks and who publishes it. */
function website(language: Language): SyncWebSiteNode {
	return Object.freeze({
		"@type": "WebSite",
		"@id": `${ABSOLUTE_SYNC_URL}#website`,
		url: ABSOLUTE_SYNC_URL,
		name: "OpenRetire Sync",
		description: syncDictionaryFor(language).description,
		inLanguage: language,
		publisher: Object.freeze({ "@id": ORGANIZATION_ID }),
	})
}

/** One Language's Sync page: its WebSite, the Organization, and OpenRetire as the program it is about. */
export function syncStructuredData(language: Language): SyncStructuredData {
	return Object.freeze({
		"@context": CONTEXT,
		"@graph": Object.freeze([
			website(language),
			organization(),
			softwareApplication(language, ABSOLUTE_SYNC_URL, syncDictionaryFor(language).description),
		] as const),
	})
}

/** One Language's Sync page's Structured data, serialized for the `<script>` element that carries it. */
export function syncStructuredDataJson(language: Language): string {
	return serializeStructuredData(syncStructuredData(language))
}
