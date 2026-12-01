/**
 * The picture step Have & owe draws (design): one bar per Account, assets rising from the ground line and debts falling
 * from it, each labelled with the value that made it. Pure: the heights scale by the amounts for drawing only, and no
 * total is ever added up here; the net worth line is the CLI's own figure.
 */
import { toChartNumber } from "../../chart/number"
import type { CurrencyTotal } from "../../contract"
import type { HaveAnswers } from "./have"
import { haveEcho, netWorthLine } from "./have-words"
import { tileOf } from "./tiles"

/** One bar: the echo it is labelled with, the side of the ground line it grows from, and its drawing height. */
export interface HaveBar {
	readonly key: string
	readonly text: string
	readonly side: "have" | "owe"
	readonly size: number
}

/** The picture's bars, the CLI's net worth line after a save, and the summary a screen reader reads. */
export interface HaveScene {
	readonly bars: readonly HaveBar[]
	readonly netWorth: string | null
	readonly summary: readonly string[]
}

/** One bar before its height is scaled: its amount as the drawing number. */
interface BarValue {
	readonly key: string
	readonly text: string
	readonly side: "have" | "owe"
	readonly amount: number
}

const DECIMAL = /^-?\d+(?:\.\d+)?$/

/** The amount a bar is drawn at; a malformed typed value draws nothing rather than throwing. */
function drawnAmount(amount: string): number {
	return DECIMAL.test(amount) ? Math.abs(toChartNumber(amount)) : 0
}

/** One bar, or null while its name or its amount is still empty. */
function barOf(
	key: string,
	name: string,
	amount: string | null,
	side: "have" | "owe",
): BarValue | null {
	if (name.trim() === "" || amount === null || amount.trim() === "") return null
	return { key, text: haveEcho(name, amount, side), side, amount: drawnAmount(amount) }
}

/** The picture's bars, and the net worth line only while nothing is unsaved. */
export function haveScene(
	answers: HaveAnswers,
	total: CurrencyTotal | null,
	changed: boolean,
): HaveScene {
	const values = [
		...answers.listed.flatMap((row) => {
			const bar = barOf(row.id, row.name, row.amount, row.side)
			return bar === null ? [] : [bar]
		}),
		...answers.rows.flatMap((row) => {
			const bar = barOf(row.key, row.name, row.value, tileOf(row.tile).side)
			return bar === null ? [] : [bar]
		}),
	]
	const highest = Math.max(0, ...values.map((bar) => bar.amount))
	const bars = values.map((bar) => ({
		key: bar.key,
		text: bar.text,
		side: bar.side,
		size: highest === 0 ? 0 : Math.round((bar.amount / highest) * 100),
	}))
	const netWorth = changed || total === null ? null : netWorthLine(total.amount)
	return {
		bars,
		netWorth,
		summary: [...bars.map((bar) => bar.text), ...(netWorth === null ? [] : [netWorth])],
	}
}
