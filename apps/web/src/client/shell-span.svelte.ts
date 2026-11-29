/**
 * The top bar's span control (web ADR 0047), built only for a page whose answer changes with the span. Keeping the
 * address write here lets the root layout stay small. This is browser state, so it lives under `src/client`.
 */
import { type Span, spanOf, spanParam, usesSpan } from "../lib/view/viewing-date/span"
import { setQueryParam } from "./query-param.svelte.js"

/** The control for a page and the address's span, or null where the toggle is not shown. */
export function spanControlFor(
	path: string,
	raw: string,
): { value: Span; onChange: (value: Span) => unknown } | null {
	const value = spanOf(raw)
	return usesSpan(path)
		? { value, onChange: (next: Span) => setQueryParam("span", spanParam(next)) }
		: null
}
