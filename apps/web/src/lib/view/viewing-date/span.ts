/**
 * The length of the span a page shows (web ADR 0047): one Reporting year or one Reporting month. Pure: text in,
 * text out, with no browser, clock or figures.
 */

/** How long a page looks at a time. Month is the default and leaves the address alone. */
export type Span = "month" | "year"

/** The Span an address asks for: only `year` asks for years, and anything else asks for a month. */
export function spanOf(raw: string): Span {
	return raw === "year" ? "year" : "month"
}

/** The address's value of a Span: years write `span=year`, months leave the parameter out. */
export function spanParam(span: Span): string {
	return span === "year" ? "year" : ""
}

/** The pages whose answer changes with the Span: Cash flow alone (web ADR 0047). */
export const SPAN_PAGES: readonly string[] = ["/cash-flow/"]

/** Whether a page honours `?span=`, by its route path and trailing slash exactly. */
export function usesSpan(path: string): boolean {
	return SPAN_PAGES.includes(path)
}
