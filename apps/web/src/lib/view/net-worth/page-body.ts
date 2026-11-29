/** The month's own Read and the words that belong to its side of the As-of (web ADR 0033). */
import type { Read, Snapshot } from "../../contract"
import { formatMonth } from "../../format"
import type { AccountNames } from "../account-names"
import { mapRead } from "../overview/map-read"
import type { NetWorthAt } from "../viewing-date/rows"
import { missingMonth } from "./missing"
import type { PlanBalances } from "./plan-balances"
import { type NetWorthView, netWorthView } from "./view"

/** The sentence the Overview shows where a future month's composition would be. */
export const ACCOUNTS_TODAY = "Accounts are shown up to today."

/** The sentence a future month shows on Net worth when its plan states no per-account split. */
export function noAccountsSplit(month: string): string {
	return `This plan states no account split for ${formatMonth(month)}.`
}

export interface PageBody {
	readonly netWorth: Read<NetWorthView> | null
	readonly today: boolean
	readonly accountsNote: string | null
	readonly failure: Read<unknown> | null
	readonly notice: string | null
}

/** The rows and sentences the page takes from the month it is showing. */
export function bodyOf(
	snapshot: Snapshot,
	at: NetWorthAt,
	plan: string,
	month: string,
	planBalances: PlanBalances | null,
	names: AccountNames,
): PageBody {
	switch (at.kind) {
		case "today":
			return {
				netWorth: mapRead(snapshot.reads.netWorth, (data) => netWorthView(data, names)),
				today: true,
				accountsNote: null,
				failure: snapshot.reads.netWorth.ok ? null : snapshot.reads.netWorth,
				notice: null,
			}
		case "past":
			return {
				netWorth: mapRead(at.read, (data) => netWorthView(data, names)),
				today: false,
				accountsNote: null,
				failure: null,
				notice: null,
			}
		case "future":
			return {
				netWorth: null,
				today: false,
				accountsNote: planBalances === null ? noAccountsSplit(month) : null,
				failure: null,
				notice: null,
			}
		case "ranOut":
			return { netWorth: null, today: false, accountsNote: null, failure: null, notice: null }
		case "missing":
			return {
				netWorth: null,
				today: false,
				accountsNote: null,
				...missingMonth(snapshot, plan, month),
			}
	}
}
