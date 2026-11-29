/**
 * The bands the net-worth chart stacks: the three largest history assets, one "Other assets" band and one
 * "Debts" band. Grouping is by Account id, so the same account keeps its colour through history and plan.
 * Values here are placement numbers only and are never shown as figures (web ADR 0002).
 */
import type { WealthColumn } from "./wealth-points"

/** Which fill and label a band draws with: three named assets, the rest, or the hatched debts. */
export type WealthTone = "one" | "two" | "three" | "other" | "debt"

/** One stacked band: the sum of its accounts' placement numbers in each column. */
export interface WealthBand {
	readonly key: string
	readonly label: string
	readonly tone: WealthTone
	readonly values: readonly (number | null)[]
}

interface Account {
	readonly key: string
	readonly label: string
	readonly value: number
	readonly history: boolean
	readonly debt: boolean
}

/** History overwrites the reference; a plan account is used only where history never named it. */
function remember(found: Map<string, Account>, column: WealthColumn): void {
	const history = column.kind === "history"
	for (const part of column.parts) {
		if (!history && found.has(part.key)) continue
		const debt = part.debt || (found.get(part.key)?.debt ?? false)
		found.set(part.key, { key: part.key, label: part.label, value: part.value, history, debt })
	}
}

/** The accounts at the column that ranks them: the last history month-end, or the first plan year-end. */
function accountsAt(columns: readonly WealthColumn[]): Account[] {
	const found = new Map<string, Account>()
	for (const column of columns) if (column.kind === "history") remember(found, column)
	for (const column of columns) if (column.kind === "plan") remember(found, column)
	return [...found.values()]
}

/** Assets by placement value, ties by the name a Read gives, so the ranking never depends on row order. */
function rank(left: Account, right: Account): number {
	return right.value - left.value || left.label.localeCompare(right.label)
}

/** The placement sum of one band at one column; null only where the column has no rows at all. */
function sum(column: WealthColumn, keys: ReadonlySet<string>): number | null {
	if (column.parts.length === 0) return null
	let total = 0
	for (const part of column.parts) if (keys.has(part.key)) total += part.value
	return total
}

/**
 * All assets except the three largest share "Other assets", and every debt shares "Debts" with a hatch.
 * An account the history never names cannot take a top-three band: it joins "Other assets" or "Debts".
 */
export function wealthGroups(columns: readonly WealthColumn[]): WealthBand[] {
	const accounts = accountsAt(columns)
	const hasHistory = columns.some((column) => column.kind === "history")
	const assets = accounts.filter((account) => !account.debt)
	const debts = accounts.filter((account) => account.debt)
	const candidates = hasHistory ? assets.filter((account) => account.history) : assets
	const top = [...candidates].sort(rank).slice(0, 3)
	const topKeys = new Set(top.map((account) => account.key))
	const rest = assets.filter((account) => !topKeys.has(account.key))
	const groups: { key: string; label: string; tone: WealthTone; keys: Set<string> }[] = []
	for (const [index, account] of top.entries()) {
		const tone = (["one", "two", "three"] as const)[index] ?? "other"
		groups.push({
			key: `asset:${account.key}`,
			label: account.label,
			tone,
			keys: new Set([account.key]),
		})
	}
	if (rest.length > 0) {
		groups.push({
			key: "other-assets",
			label: "Other assets",
			tone: "other",
			keys: new Set(rest.map((account) => account.key)),
		})
	}
	if (debts.length > 0) {
		groups.push({
			key: "debts",
			label: "Debts",
			tone: "debt",
			keys: new Set(debts.map((account) => account.key)),
		})
	}
	return groups.map((group) => ({
		key: group.key,
		label: group.label,
		tone: group.tone,
		values: columns.map((column) => sum(column, group.keys)),
	}))
}
