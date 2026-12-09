import type { SpaceState } from "../sync/store"
import { toMinor } from "./amount"
import { type AccountView, accountsOf } from "./records"
import { transactionsOf } from "./records-tx"
import { monthRows, rowsOf } from "./tools-rows"
import { type Buckets, bucketOf, keyOf, signedOf } from "./tools-shared"

type Visit = (category: AccountView, currency: string, minor: bigint, month: string) => void

/** Spending and income totals by category, optionally for one month as YYYY-MM. */
export function categoryTotals(state: SpaceState, month: string | undefined): unknown {
	const accounts = accountsOf(state.records)
	const buckets: Buckets = new Map()
	const skipped = eachCategoryLeg(state, accounts, month, (category, currency, minor) => {
		const bucket = keyOf(category.id, currency)
		buckets.set(bucket, bucketOf(buckets, bucket) + signedOf(category.type, minor))
	})
	return { month: month ?? null, categories: rowsOf(buckets, accounts), skippedLegs: skipped }
}

/** Income, expenses and net per month and currency, from the category legs. */
export function monthlyTotals(state: SpaceState): unknown {
	const accounts = accountsOf(state.records)
	const income: Buckets = new Map()
	const expenses: Buckets = new Map()
	eachCategoryLeg(state, accounts, undefined, (category, currency, minor, month) => {
		const bucket = keyOf(month, currency)
		const target = category.type === "expense" ? expenses : income
		const delta = category.type === "expense" ? minor : -minor
		target.set(bucket, bucketOf(target, bucket) + delta)
	})
	return { months: monthRows(income, expenses) }
}

/** Visits every leg on a category account, with its amount in minor units. Returns the unreadable count. */
function eachCategoryLeg(
	state: SpaceState,
	accounts: ReadonlyMap<string, AccountView>,
	month: string | undefined,
	visit: Visit,
): number {
	let skipped = 0
	for (const tx of transactionsOf(state.records)) {
		if (month !== undefined && !tx.date.startsWith(month)) continue
		skipped += visitTx(tx.legs, accounts, tx.date.slice(0, 7), visit)
	}
	return skipped
}

function visitTx(
	legs: readonly import("./records").LegView[],
	accounts: ReadonlyMap<string, AccountView>,
	month: string,
	visit: Visit,
): number {
	let skipped = 0
	for (const leg of legs) {
		const category = categoryOf(accounts, leg.account)
		if (category === undefined) continue
		const minor = toMinor(leg.amount, leg.currency)
		if (minor === null) skipped++
		else visit(category, leg.currency, minor, month)
	}
	return skipped
}

function categoryOf(
	accounts: ReadonlyMap<string, AccountView>,
	accountId: string,
): AccountView | undefined {
	const category = accounts.get(accountId)
	return category !== undefined && (category.type === "expense" || category.type === "income")
		? category
		: undefined
}
