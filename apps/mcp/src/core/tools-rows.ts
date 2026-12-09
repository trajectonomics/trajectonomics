import { toDecimal } from "./amount"
import type { AccountView } from "./records"
import { type Buckets, bucketOf } from "./tools-shared"

export function rowsOf(buckets: Buckets, accounts: ReadonlyMap<string, AccountView>): unknown {
	return [...buckets.entries()]
		.flatMap(([bucket, minor]) => {
			if (minor === 0n) return []
			const [accountId, currency] = JSON.parse(bucket) as [string, string]
			const category = accounts.get(accountId)
			return [
				{
					accountId,
					name: category?.name ?? accountId,
					type: category?.type ?? "",
					currency,
					total: toDecimal(minor, currency),
					minor,
				},
			]
		})
		.sort(
			(a, b) =>
				a.currency.localeCompare(b.currency) ||
				(a.minor < b.minor ? 1 : a.minor > b.minor ? -1 : 0),
		)
		.map(({ minor: _minor, ...row }) => row)
}

export function monthRows(income: Buckets, expenses: Buckets): unknown {
	const keys = [...new Set([...income.keys(), ...expenses.keys()])].sort()
	return keys.map((bucket) => {
		const [month, currency] = JSON.parse(bucket) as [string, string]
		const inMinor = bucketOf(income, bucket)
		const outMinor = bucketOf(expenses, bucket)
		return {
			month,
			currency,
			income: toDecimal(inMinor, currency),
			expenses: toDecimal(outMinor, currency),
			net: toDecimal(inMinor - outMinor, currency),
		}
	})
}
