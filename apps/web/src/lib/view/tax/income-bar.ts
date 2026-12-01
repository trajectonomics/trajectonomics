import { toChartNumber } from "../../chart"
import type { TaxWalk } from "../../contract"
import { isAboveZero } from "../../format"

export type IncomeBarKey = "expenses" | "allowances" | "taxable"

export interface IncomeBarPart {
	readonly key: IncomeBarKey
	readonly name: string
	readonly amount: string
	/** The percentage of the bar where this part starts. */
	readonly start: number
	/** The percentage of the bar this part takes. */
	readonly width: number
}

export interface IncomeBar {
	readonly assessable: string
	/** Expenses, allowances and taxable income, in that order. */
	readonly parts: readonly IncomeBarPart[]
	readonly tax: {
		readonly amount: string
		readonly start: number
		readonly width: number
		/** Whether the due is above zero, which a fixed-size pointer marks whatever its width rounds to. */
		readonly owes: boolean
		/** After the bar, before it, or on its own line under it when neither side has room. */
		readonly side: "after" | "before" | "under"
		readonly labelAt: number
	}
}

interface Definition {
	readonly key: IncomeBarKey
	readonly name: string
	readonly amount: string
}

function definitions(walk: TaxWalk): readonly Definition[] {
	return [
		{ key: "expenses", name: "Expenses", amount: walk.expenses },
		{ key: "allowances", name: "Allowances", amount: walk.allowances },
		{ key: "taxable", name: "Taxable income", amount: walk.taxableIncome },
	]
}

function round(value: number): number {
	return Math.round(value * 100) / 100
}

function clamp(value: number, room: number): number {
	return Math.min(Math.max(0, value), room)
}

/** A label needs about 30% of a phone-wide bar: after the tax bar while that much is left, else before it, else under it. */
function sideOf(start: number, width: number): "after" | "before" | "under" {
	if (start + width <= 70) return "after"
	return start >= 30 ? "before" : "under"
}

/**
 * One income bar: assessable income cut into the CLI's expenses, allowances and taxable income, with the CLI's
 * tax due drawn under the taxable part. Every figure on screen stays a CLI string; the numbers only place marks.
 */
export function incomeBar(walk: TaxWalk, due: string): IncomeBar | null {
	if (!isAboveZero(walk.assessable)) return null
	const total = toChartNumber(walk.assessable)
	const percent = (amount: number) => round((amount / total) * 100)
	const parts: IncomeBarPart[] = []
	let offset = 0
	let taxableOffset = 0
	let taxableStart = 0
	for (const definition of definitions(walk)) {
		const drawn = clamp(toChartNumber(definition.amount), total - offset)
		if (definition.key === "taxable") {
			taxableOffset = offset
			taxableStart = percent(offset)
		}
		parts.push({
			key: definition.key,
			name: definition.name,
			amount: definition.amount,
			start: percent(offset),
			width: percent(drawn),
		})
		offset += drawn
	}
	const taxWidth = percent(clamp(toChartNumber(due), total - taxableOffset))
	const side = sideOf(taxableStart, taxWidth)
	return {
		assessable: walk.assessable,
		parts,
		tax: {
			amount: due,
			start: taxableStart,
			width: taxWidth,
			owes: isAboveZero(due),
			side,
			labelAt: side === "after" ? round(taxableStart + taxWidth) : taxableStart,
		},
	}
}
