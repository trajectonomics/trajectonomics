import type { Language } from "../language/language"
import { ORGANIZATION_ID } from "./structured-data-organization"

/**
 * The WebSite node: the Site as a site, at one address, in its Language. The organisation's home
 * carries it, because that is the page a search engine reads a site's name from; a product page
 * carries its application instead (ADR 0045).
 */
export interface WebsiteNode {
	readonly "@type": "WebSite"
	readonly "@id": string
	readonly url: string
	readonly name: string
	readonly inLanguage: Language
	readonly publisher: { readonly "@id": string }
}

/** The one WebSite node builder, so every node names the same publisher and the same `@id` shape. */
export function websiteNode(language: Language, url: string, name: string): WebsiteNode {
	return Object.freeze({
		"@type": "WebSite",
		"@id": `${url}#website`,
		url,
		name,
		inLanguage: language,
		publisher: Object.freeze({ "@id": ORGANIZATION_ID }),
	})
}
