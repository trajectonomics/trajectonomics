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

/** What a page's viewing-date menu picks: Tax picks a tax year, every other page a month (web ADR 0039). */
export type ViewingMode = "month" | "tax-year"

/** The mode of a page, by its route path and trailing slash exactly. */
export function viewingModeOf(path: string): ViewingMode {
	return path === "/tax/" ? "tax-year" : "month"
}
