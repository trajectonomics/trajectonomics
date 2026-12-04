/**
 * Step Have & owe's picture bars before they are grouped (design): one bar per drawn Account, its amount from the
 * Account's words and its side from the sign a listed Account states. Pure.
 */
import { toChartNumber } from "../../chart/number"
import { typedAmount } from "../plan-items/form"
import type { HaveAnswers } from "./have"
import type { HaveBar } from "./have-scene"
import { haveAmount, listedAmount } from "./have-words"
import { tileOf } from "./tiles"
import type { SetupOwner } from "./you"

/** One bar before its width is scaled: the owner it belongs to and its absolute amount as the drawing number. */
export interface BarValue extends Omit<HaveBar, "size"> {
	readonly owner: SetupOwner
	readonly magnitude: number
}

/** The side a listed Account's sign draws: below zero is a debt, above zero an asset, and zero keeps its own side. */
export function sideOf(number: number, side: "have" | "owe"): "have" | "owe" {
	if (number < 0) return "owe"
	return number > 0 ? "have" : side
}

/** One bar, or null while its name is empty or its amount is not a number `typedAmount` reads. */
export function barOf(
	key: string,
	name: string,
	amount: string | null,
	side: "have" | "owe",
	owner: SetupOwner,
	listed: boolean,
): BarValue | null {
	if (name.trim() === "" || amount === null) return null
	const plain = typedAmount(amount)
	if (plain === null) return null
	const number = toChartNumber(plain)
	const words = listed ? listedAmount(plain, side) : haveAmount(plain, side)
	return {
		key,
		name,
		amount: words.compact,
		exact: words.exact,
		side: listed ? sideOf(number, side) : side,
		owner,
		magnitude: Math.abs(number),
	}
}

/** Every bar the answers draw, the ledger's first; without a partner every one is the holder's. */
export function barsOf(answers: HaveAnswers, hasPartner: boolean): readonly BarValue[] {
	return [
		...answers.listed.flatMap((row) => {
			const owner = hasPartner ? row.owner : "me"
			const bar = barOf(row.id, row.name, row.amount, row.side, owner, true)
			return bar === null ? [] : [bar]
		}),
		...answers.rows.flatMap((row) => {
			const owner = hasPartner ? row.owner : "me"
			const bar = barOf(row.key, row.name, row.value, tileOf(row.tile).side, owner, false)
			return bar === null ? [] : [bar]
		}),
	]
}

/** A bar as drawn: its width in percent of the half, on the scale whose largest amount fills it. */
export function drawn(bar: BarValue, largest: number): HaveBar {
	const size = largest === 0 ? 0 : Math.round((bar.magnitude / largest) * 100)
	return {
		key: bar.key,
		name: bar.name,
		amount: bar.amount,
		exact: bar.exact,
		side: bar.side,
		size,
	}
}
