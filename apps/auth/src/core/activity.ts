/**
 * The Activity log's one merge rule (ADR 0013): every source's events newest first, unreadable
 * dates dropped, and at most `cap` kept. The endpoint reads the sources; the words come from the
 * page's dictionary by kind, so no sentence is built here.
 */

/** Every fact the log can show: a sign-in, an app approval, a consent answer, an MCP token change. */
export type ActivityKind =
	| "sign-in"
	| "grant"
	| "consent-yes"
	| "consent-no"
	| "mcp-issued"
	| "mcp-revoked"

/** One log row: its kind, when it happened, and the name or device that makes it readable. */
export type ActivityEvent = {
	readonly kind: ActivityKind
	readonly at: string
	readonly detail?: string
}

/** The newest-first merge, capped: the rows the page shows, and nothing older than the cap. */
export function mergeActivity(
	events: readonly ActivityEvent[],
	cap = 50,
): readonly ActivityEvent[] {
	return events
		.filter((event) => !Number.isNaN(Date.parse(event.at)))
		.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
		.slice(0, cap)
}
