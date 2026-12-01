/**
 * Step Have & owe's picture bars before they are grouped (design): one bar per drawn Account, its echo from the
 * Account's words and its side from the sign a listed Account states. Pure.
 */
import { toChartNumber } from "../../chart/number"
import { typedAmount } from "../plan-items/form"
import type { HaveBar } from "./have-scene"
import { haveEcho, listedEcho } from "./have-words"
import type { SetupOwner } from "./you"

/** One bar before its height is scaled: its signed amount as the drawing number and the owner it belongs to. */
export interface BarValue {
	readonly key: string
	readonly text: string
	readonly side: "have" | "owe"
	readonly owner: SetupOwner
	readonly amount: number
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
	return {
		key,
		text: listed ? listedEcho(name, plain, side) : haveEcho(name, plain, side),
		side: listed ? sideOf(number, side) : side,
		owner,
		amount: Math.abs(number),
	}
}

/** A bar without the owner and amount the drawing does not use. */
export function drawn(bar: BarValue & { readonly size: number }): HaveBar {
	return { key: bar.key, text: bar.text, side: bar.side, size: bar.size }
}
