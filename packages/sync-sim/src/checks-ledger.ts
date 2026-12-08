import type { RecordState } from "@trajectonomics/sync-core"

/**
 * Every live ledger transaction's legs sum to zero in each currency (ADR 0008). Amounts are decimal
 * text, read as whole satang, so the sum is exact. A transaction without legs is not checked, since it
 * has not been written in full yet.
 */
export function unbalancedTransaction(records: readonly RecordState[]): string | undefined {
	for (const record of records) {
		const sums =
			record.type === "ledger.transaction" && record.fields["deleted"]?.[0] !== true
				? legSums(record)
				: undefined
		const [currency, sum] = [...(sums ?? [])].find(([, total]) => total !== 0n) ?? []
		if (currency !== undefined)
			return `transaction ${record.id} is ${sum} ${currency} out of balance`
	}
	return undefined
}

/** The sum of a transaction's legs in each currency, or `undefined` when it has no legs yet. */
function legSums(record: RecordState): Map<string, bigint> | undefined {
	const legs = record.fields["legs"]?.[0]
	if (!Array.isArray(legs)) return undefined
	const sums = new Map<string, bigint>()
	for (const leg of legs as unknown as readonly Leg[]) {
		sums.set(leg.currency, (sums.get(leg.currency) ?? 0n) + satangOf(leg.amount))
	}
	return sums
}

type Leg = { readonly amount: string; readonly currency: string }

/** Decimal text in baht to whole satang, read exactly: "-12.50" is -1250. */
export function satangOf(text: string): bigint {
	const negative = text.startsWith("-")
	const [whole = "0", fraction = "0"] = text.replace("-", "").split(".")
	const value = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))
	return negative ? -value : value
}
