import { type JsonValue, type RecordState, valuesOf } from "@trajectonomics/sync-core"
import { alive, type LegView } from "./records"

const text = (value: JsonValue | undefined): string => (typeof value === "string" ? value : "")

/** One transaction as the tools read it: its plain field values, legs included. */
export type TransactionView = {
	readonly id: string
	readonly date: string
	readonly time: string
	readonly memo: string
	readonly payee: string
	readonly legs: readonly LegView[]
	readonly values: Readonly<Record<string, JsonValue>>
}

/** The live transactions, newest first. */
export function transactionsOf(records: readonly RecordState[]): readonly TransactionView[] {
	const transactions: TransactionView[] = []
	for (const record of alive(records)) {
		if (record.type !== "ledger.transaction") continue
		const values = valuesOf(record)
		transactions.push({
			id: record.id,
			date: text(values["date"]),
			time: text(values["time"]),
			memo: text(values["memo"]),
			payee: text(values["payee"]),
			legs: legsOf(values["legs"]),
			values,
		})
	}
	return transactions.sort(
		(a, b) =>
			b.date.localeCompare(a.date) || b.time.localeCompare(a.time) || a.id.localeCompare(b.id),
	)
}

function legsOf(value: JsonValue | undefined): readonly LegView[] {
	if (!Array.isArray(value)) return []
	const legs: LegView[] = []
	for (const item of value) {
		if (typeof item !== "object" || item === null || Array.isArray(item)) continue
		const leg = item as Record<string, JsonValue>
		if (
			typeof leg["account"] !== "string" ||
			typeof leg["amount"] !== "string" ||
			typeof leg["currency"] !== "string"
		)
			continue
		legs.push({
			account: leg["account"],
			amount: leg["amount"],
			currency: leg["currency"],
			...(typeof leg["openjot.role"] === "string" ? { role: leg["openjot.role"] } : {}),
		})
	}
	return legs
}
