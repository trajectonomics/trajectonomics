import type { JsonObject, JsonValue } from "./jcs"
import type { Problem } from "./ledger-problem"
import { compareUtf8 } from "./order"
import {
	amountField,
	amountOf,
	badField,
	currencyProblems,
	field,
	isDay,
	isMonth,
	isMonthsText,
	keysProblems,
} from "./share-fields"
import { isShareName } from "./share-name"

/** The month summary type (ADR 0010, decision 6): a month's totals and its largest categories. */
export const MONTH_SUMMARY = "openjot.month-summary"

/** The plan summary type (ADR 0010, decision 6): a plan's net worth as of a day. */
export const PLAN_SUMMARY = "openretire.plan-summary"

/** The two summary types a summary space can switch on, and nothing else. */
export const SUMMARY_TYPES: readonly string[] = [MONTH_SUMMARY, PLAN_SUMMARY]

/** A month holds at most this many categories (ADR 0010, decision 6). */
const MAX_CATEGORIES = 50

type Pair = { readonly name: string; readonly amount: bigint }

/** The problems with an `openjot.month-summary` record: its id is the month, and its `month` field repeats it. */
export function monthProblems(id: string, values: JsonObject): Problem[] {
	const problems = keysProblems(values, ["month", "currency", "income", "spending", "categories"])
	if (!isMonth(id)) problems.push(badField("id"))
	field(values, "month", (value) => value === id, problems)
	const currency = currencyProblems(values, problems)
	if (currency !== undefined) {
		amountField(values, "income", currency, problems)
		amountField(values, "spending", currency, problems)
	}
	field(values, "categories", (value) => categoriesOk(value, currency), problems)
	return problems
}

/** The problems with an `openretire.plan-summary` record: its id is `plan`, and its dates and months are text. */
export function planProblems(id: string, values: JsonObject): Problem[] {
	const required = ["as_of", "currency", "net_worth"]
	const problems = keysProblems(values, required, ["stop_work", "safety_net_months"])
	if (id !== "plan") problems.push(badField("id"))
	field(values, "as_of", isDay, problems)
	field(values, "stop_work", isDay, problems)
	field(values, "safety_net_months", isMonthsText, problems)
	const currency = currencyProblems(values, problems)
	if (currency !== undefined) amountField(values, "net_worth", currency, problems)
	return problems
}

/** A summary space's `summaries`: a non-empty list of the summary types, each once. */
export function summariesOk(value: JsonValue | undefined): boolean {
	if (!Array.isArray(value) || value.length === 0) return false
	const known = value.filter((item) => typeof item === "string" && SUMMARY_TYPES.includes(item))
	return known.length === value.length && new Set(known).size === known.length
}

/** At most 50 `[name, amount]` pairs: share-name names, amounts in the currency, names unique, largest first. */
function categoriesOk(value: JsonValue, currency: string | undefined): boolean {
	if (!Array.isArray(value) || value.length > MAX_CATEGORIES) return false
	const pairs = value.map((item) => pairOf(item, currency))
	if (!pairs.every(isPair)) return false
	return new Set(pairs.map((pair) => pair.name)).size === pairs.length && largestFirst(pairs)
}

/** One `[name, amount]` pair. Without a known currency the amount is not checked, because the currency is already a problem. */
function pairOf(item: JsonValue, currency: string | undefined): Pair | undefined {
	if (!Array.isArray(item) || item.length !== 2) return undefined
	const [name, amount] = item
	if (!isShareName(name)) return undefined
	if (currency === undefined) return { name, amount: 0n }
	const minor = amountOf(amount, currency)
	return minor === undefined ? undefined : { name, amount: minor }
}

function isPair(pair: Pair | undefined): pair is Pair {
	return pair !== undefined
}

/** Each pair is larger than the next, or equal to it with a name that sorts first (ties in name order). */
function largestFirst(pairs: readonly Pair[]): boolean {
	return pairs.every((pair, index) => {
		const next = pairs[index + 1]
		if (next === undefined) return true
		if (pair.amount !== next.amount) return pair.amount > next.amount
		return compareUtf8(pair.name, next.name) < 0
	})
}
