/** The words the wealth chart carries: one caption, one screen-reader summary and the accessible table rows. */
import { formatDate, maskMoney } from "../../format"
import type { WealthColumn } from "./wealth-points"

/** The one line under the chart naming which part is monthly and which is yearly. */
export const WEALTH_CAPTION = "Months up to today, then the plan's year-ends"

/** One screen-reader table row: the date, the net and every account's own CLI string. */
export interface WealthWordRow {
	readonly date: string
	readonly net: string
	readonly key: string
	readonly parts: readonly {
		readonly key: string
		readonly label: string
		readonly amount: string
	}[]
}

export interface WealthWords {
	readonly caption: string
	readonly summary: string
	readonly rows: readonly WealthWordRow[]
}

/** Hide amounts masks every figure, including the text a screen reader reads; "Not stated" is not a figure. */
function figure(amount: string, hidden: boolean): string {
	return hidden ? maskMoney(amount) : amount
}

/** The chart's words, built from the same columns it draws so no other figure can slip in. */
export function wealthWords(columns: readonly WealthColumn[], hidden: boolean): WealthWords {
	return {
		caption: WEALTH_CAPTION,
		summary:
			"Assets stack above zero and debts below; the net-worth line is solid through the months up to today and dashed through the plan's year-ends.",
		rows: columns.map((column) => ({
			key: `${column.kind}:${column.date}`,
			date: formatDate(column.date),
			net: column.net === null ? "Not stated" : figure(column.net, hidden),
			parts: column.parts.map((part) => ({
				key: part.key,
				label: part.label,
				amount: figure(part.amount, hidden),
			})),
		})),
	}
}
