import { serializeStructuredData } from "./structured-data"
import { type OrganizationNode, organization } from "./structured-data-organization"

/** The vocabulary every block states its keys come from. */
const CONTEXT = "https://schema.org"

/**
 * The organisation home's Structured data: the Organization alone. The home states the goal and
 * names its products; the products' own pages carry their application nodes (ADR 0045).
 */
export interface OrgStructuredData {
	readonly "@context": string
	readonly "@graph": readonly [OrganizationNode]
}

/** The one Organization the organisation home names, and the publisher every product page points at. */
export function orgStructuredData(): OrgStructuredData {
	return Object.freeze({
		"@context": CONTEXT,
		"@graph": Object.freeze([organization()] as const),
	})
}

/** The organisation home's Structured data, serialized for the `<script>` element that carries it. */
export function orgStructuredDataJson(): string {
	return serializeStructuredData(orgStructuredData())
}
