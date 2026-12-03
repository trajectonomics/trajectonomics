/**
 * The Structured data vocabulary every page shares: the serializer. Each page's nodes live in its
 * own module (`org-structured-data.ts`, `openretire-structured-data.ts`, ...), so one page's graph
 * cannot leak into another's (ADR 0030, ADR 0045).
 */

/** The block as a `<script>` body, with every `<` escaped so no text can close the element. */
export function serializeStructuredData(block: unknown): string {
	return JSON.stringify(block).replace(/</g, "\\u003c")
}
