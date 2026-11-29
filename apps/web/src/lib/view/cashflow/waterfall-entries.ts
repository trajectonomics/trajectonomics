import { toChartNumber } from "../../chart"
import type { WaterfallEntry } from "../../chart/waterfall-types"
import type { CashflowFocus } from "./focus"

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
