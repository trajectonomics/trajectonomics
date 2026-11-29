import { toChartNumber } from "../../chart"
import type { CashflowFocus } from "./focus"

export type WaterfallKind = "total" | "step" | "left" | "unmet"

export interface WaterfallEntry {
	readonly kind: WaterfallKind
	readonly key: string
	readonly name: string
	readonly amount: string
	readonly value: number
}

export function waterfallEntries(focus: CashflowFocus): WaterfallEntry[] {
	const moneyIn: WaterfallEntry = {
		kind: "total",
		key: "income",
		name: "Money in",
		amount: focus.moneyIn,
		value: Math.max(0, toChartNumber(focus.moneyIn)),
	}
	if (focus.short) {
		return [
			moneyIn,
			{
				kind: "unmet",
				key: "unmet",
				name: "Unmet",
				amount: focus.answer,
				value: Math.max(0, toChartNumber(focus.answer)),
			},
		]
	}
	return [
		moneyIn,
		...focus.segments
			.filter((segment) => !segment.accent)
			.map(
				(segment): WaterfallEntry => ({
					kind: "step",
					key: segment.key,
					name: segment.name,
					amount: segment.amount,
					value: Math.max(0, toChartNumber(segment.amount)),
				}),
			),
		{
			kind: "left",
			key: "left-over",
			name: "Left over",
			amount: focus.answer,
			value: Math.max(0, toChartNumber(focus.answer)),
		},
	]
}
