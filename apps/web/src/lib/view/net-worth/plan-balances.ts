/**
 * The Accounts a plan states at the end of the plan year that holds a future month, read from the main
 * projection's `balances` table (cli ADR 0060). Pure: no `Date`, no money arithmetic, no sums (web ADR 0002).
 */
import type {
	HouseholdDocument,
	ProjectionTables,
	ScenarioDocument,
	Snapshot,
} from "../../contract"
import { accountNames } from "../account-names"
import { type ItemNames, itemLabel, itemNames } from "../item-names"
import { lastDayOf } from "../viewing-date/month"

/** One Account's value on a plan-year end, as the CLI states it, with the name a Read gives it. */
export interface PlanBalance {
	readonly id: string
	readonly name: string
	readonly amount: string
}

/** The Accounts of one plan-year end, in the `balances` table's order. Nothing is summed. */
export interface PlanBalances {
	readonly date: string
	readonly currency: string
	readonly assets: readonly PlanBalance[]
	readonly debts: readonly PlanBalance[]
}

type BalancesTable = Extract<ProjectionTables[number], { name: "balances" }>
type BalanceRow = BalancesTable["rows"][number]

/** A zero in the CLI's decimal form, signed or not: `0`, `0.00`, `-0.00`, `000.000`. */
const ZERO = /^-?0+(\.0+)?$/

/** The first date on or after `end`, with its non-zero rows; null when no date qualifies. */
function firstBalances(
	rows: readonly BalanceRow[],
	end: string,
): { date: string; rows: BalanceRow[] } | null {
	const dates = [...new Set(rows.map((row) => row.date))].filter((date) => date >= end).sort()
	const date = dates[0]
	if (date === undefined) return null
	return { date, rows: rows.filter((row) => row.date === date && !ZERO.test(row.amount)) }
}

/** One plan's document and household, as its Scenario Read states them. */
interface PlanDocument {
	readonly scenarioDoc: ScenarioDocument
	readonly household: HouseholdDocument | null
}

/** The plan's document, or null when its Scenario Read is missing or failed. */
function documentOf(snapshot: Snapshot, plan: string): PlanDocument | null {
	const read = snapshot.reads.documents[plan]
	if (read === undefined || !read.ok) return null
	return { scenarioDoc: read.data.scenario.document, household: read.data.scenario.household }
}

/** The names a plan's Account ids take, from the same lookup today's Net worth page uses. */
function namesOf(snapshot: Snapshot, doc: PlanDocument | null): ItemNames {
	return itemNames(
		accountNames(snapshot.reads.accounts),
		doc?.household ?? null,
		doc?.scenarioDoc ?? null,
	)
}

/** A plan's Account kinds and the names a Read gives them, shared with the wealth chart's plan columns. */
export function planAccounts(
	snapshot: Snapshot,
	plan: string,
): { kinds: ReadonlyMap<string, string>; names: ItemNames } {
	const doc = documentOf(snapshot, plan)
	return {
		kinds: new Map((doc?.scenarioDoc.accounts ?? []).map((account) => [account.id, account.kind])),
		names: namesOf(snapshot, doc),
	}
}

/** The rows at one date, divided by the document's Account kind; an unlisted Account is an asset. */
function divide(
	rows: readonly BalanceRow[],
	kinds: ReadonlyMap<string, string>,
	names: ItemNames,
): { assets: PlanBalance[]; debts: PlanBalance[] } {
	const assets: PlanBalance[] = []
	const debts: PlanBalance[] = []
	for (const row of rows) {
		const balance: PlanBalance = {
			id: row.account,
			name: itemLabel(names, "account", row.account).text,
			amount: row.amount,
		}
		if (kinds.get(row.account) === "liability") debts.push(balance)
		else assets.push(balance)
	}
	return { assets, debts }
}

/**
 * The first `balances` date on or after the month's last day, with its Accounts divided by the kind the plan's
 * document states. Null when the projection Read failed, states no `balances` table, no date qualifies, or the
 * date it would take is on or after the day the plan runs out.
 */
export function planBalancesAt(
	snapshot: Snapshot,
	plan: string,
	month: string,
): PlanBalances | null {
	const read = snapshot.reads.projections[plan]
	if (read?.ok !== true) return null
	const table = read.data.tables.find((entry): entry is BalancesTable => entry.name === "balances")
	if (table === undefined) return null
	const first = firstBalances(table.rows, lastDayOf(month))
	if (first === null) return null
	// A plan-year end on or after the run-out states what was left once the money ran out, not the month's Accounts.
	const runsOut = read.data.runsOut?.date ?? null
	if (runsOut !== null && first.date >= runsOut) return null
	const { kinds, names } = planAccounts(snapshot, plan)
	return {
		date: first.date,
		currency: read.data.currency,
		...divide(first.rows, kinds, names),
	}
}
