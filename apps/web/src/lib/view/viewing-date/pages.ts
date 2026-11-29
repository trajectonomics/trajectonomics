/**
 * The pages whose answer changes with the viewing date (web ADR 0033). Each slice adds its page when it wires the
 * date, so Print and the picker never claim a page that ignores it.
 */
export const VIEWING_PAGES: readonly string[] = [
	"/",
	"/cash-flow/",
	"/net-worth/",
	"/optimize/withdrawals/",
	"/tax/",
]

/** Whether a page uses the viewing date, by its route path and trailing slash exactly. */
export function usesViewingDate(path: string): boolean {
	return VIEWING_PAGES.includes(path)
}

import { type Span, usesSpan } from "./span"

/** What a page's viewing-date menu picks: Tax a tax year, Cash flow in Year view a Reporting year, else a month. */
export type ViewingMode = "month" | "year" | "tax-year"

/** The mode of a page, by its route path and trailing slash exactly. Tax stays in tax-year mode (web ADR 0039). */
export function viewingModeOf(path: string, span: Span): ViewingMode {
	if (path === "/tax/") return "tax-year"
	return usesSpan(path) && span === "year" ? "year" : "month"
}
