import type { Snapshot } from "../../contract"
import { ledgerState } from "../../snapshot/ledger"

/** The Welcome page's own path. */
export const START_PATH = "/start/"

/** The Accounts page's own path. */
export const START_ACCOUNTS_PATH = "/start/accounts/"

/** What the start screens owe a person: Welcome, Accounts, or the Dashboard they already have. */
export type StartRoute = "welcome" | "accounts" | "overview"

/** What the start screens show for a Snapshot: Welcome with no ledger, Accounts with nothing in it, else Overview. */
export function startRoute(snapshot: Snapshot): StartRoute {
	if (ledgerState(snapshot) === "missing") return "welcome"
	const accounts = snapshot.reads.accounts
	const scenarios = snapshot.reads.scenarios
	const empty = accounts.ok && accounts.data.accounts.length === 0
	return empty && scenarios.ok && scenarios.data.scenarios.length === 0 ? "accounts" : "overview"
}

/** Where a page must send the visit first, or null to stay: the one routing rule of the start screens. */
export function startRedirect(input: {
	snapshot: Snapshot | null
	path: string
	editable: boolean
	accountsSeen: boolean
}): "/start/" | "/start/accounts/" | "/" | null {
	if (input.snapshot === null) return null
	const route = startRoute(input.snapshot)
	if (route === "welcome") return input.path === START_PATH ? null : START_PATH
	if (!input.editable) return null
	if (input.path === START_PATH) return route === "accounts" ? START_ACCOUNTS_PATH : "/"
	if (input.path === "/" && route === "accounts" && !input.accountsSeen) return START_ACCOUNTS_PATH
	return null
}
