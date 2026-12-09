import { type JsonValue, validateShareRecord } from "@trajectonomics/sync-core"
import type { StoredRecord } from "../store/tables-records"
import { MONTH_SUMMARY, PLAN_SUMMARY } from "./plan-summary"
import { isGone, shareValues } from "./record-values"

/** A plan summary as `sync shared` shows it: the record's fields, nothing more (ADR-0095 §12). */
export type PlanView = {
	readonly as_of: string
	readonly currency: string
	readonly net_worth: string
	readonly stop_work?: string | undefined
	readonly safety_net_months?: string | undefined
}

/** A month summary as `sync shared` shows it (ADR-0095 §12). */
export type MonthView = {
	readonly month: string
	readonly currency: string
	readonly income: string
	readonly spending: string
	readonly categories: readonly (readonly [string, string])[]
}

/** What one space's live summary records show: the plan and months that validate, and how many did not. */
export type SpaceSummaries = {
	readonly plan: PlanView | null
	readonly months: readonly MonthView[]
	readonly invalid: number
}

/**
 * A space's summary records as views (ADR-0095 §12): each live record read without its `deleted`
 * field and validated; one that fails is counted in `invalid` and not shown. Months newest first.
 */
export function summariesOf(records: readonly StoredRecord[]): SpaceSummaries {
	let plan: PlanView | null = null
	const months: MonthView[] = []
	let invalid = 0
	for (const record of records) {
		const view = viewOf(record)
		if (view === undefined) continue
		if (view === null) invalid++
		else if (record.type === PLAN_SUMMARY) plan = view as PlanView
		else months.push(view as MonthView)
	}
	months.sort((left, right) => (left.month < right.month ? 1 : -1))
	return { plan, months, invalid }
}

/** One record's view: undefined when it is not a live summary record, null when it does not validate. */
function viewOf(record: StoredRecord): PlanView | MonthView | null | undefined {
	if (isGone(record)) return undefined
	if (record.type === PLAN_SUMMARY) return planOf(record)
	if (record.type === MONTH_SUMMARY) return monthOf(record)
	return undefined
}

/** A live plan record's view, or null when `validateShareRecord` refuses it. */
function planOf(record: StoredRecord): PlanView | null {
	const values = shareValues(record)
	if (values === undefined || !validateShareRecord(record.type, record.id, values).ok) return null
	const asOf = textOf(values["as_of"])
	const currency = textOf(values["currency"])
	const netWorth = textOf(values["net_worth"])
	if (asOf === undefined || currency === undefined || netWorth === undefined) return null
	const stopWork = textOf(values["stop_work"])
	const safetyNet = textOf(values["safety_net_months"])
	return {
		as_of: asOf,
		currency,
		net_worth: netWorth,
		...(stopWork === undefined ? {} : { stop_work: stopWork }),
		...(safetyNet === undefined ? {} : { safety_net_months: safetyNet }),
	}
}

/** A live month record's view, or null when `validateShareRecord` refuses it. */
function monthOf(record: StoredRecord): MonthView | null {
	const values = shareValues(record)
	if (values === undefined || !validateShareRecord(record.type, record.id, values).ok) return null
	const month = textOf(values["month"])
	const currency = textOf(values["currency"])
	const income = textOf(values["income"])
	const spending = textOf(values["spending"])
	const categories = categoriesOf(values["categories"])
	if (
		month === undefined ||
		currency === undefined ||
		income === undefined ||
		spending === undefined
	) {
		return null
	}
	if (categories === null) return null
	return { month, currency, income, spending, categories }
}

function categoriesOf(value: JsonValue | undefined): readonly (readonly [string, string])[] | null {
	if (!Array.isArray(value)) return null
	const pairs: (readonly [string, string])[] = []
	for (const item of value) {
		if (!Array.isArray(item) || item.length !== 2) return null
		const name = textOf(item[0])
		const amount = textOf(item[1])
		if (name === undefined || amount === undefined) return null
		pairs.push([name, amount])
	}
	return pairs
}

function textOf(value: JsonValue | undefined): string | undefined {
	return typeof value === "string" ? value : undefined
}
