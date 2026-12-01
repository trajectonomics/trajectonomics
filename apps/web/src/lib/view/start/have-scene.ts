/**
 * The picture step Have & owe draws: one bar per Account grouped under its owner, assets above one ground line and
 * debts below it. Pure: heights scale the amounts for drawing only, and the net worth line is the CLI's own figure.
 */
import { toChartNumber } from "../../chart/number"
import type { CurrencyTotal } from "../../contract"
import { typedAmount } from "../plan-items/form"
import type { HaveAnswers } from "./have"
import { haveEcho, netWorthLine } from "./have-words"
import { tileOf } from "./tiles"
import type { SetupOwner } from "./you"

/** The most bars one owner's group draws; the rest are stated as text under the picture. */
export const HAVE_GROUP_CAP = 8

/** One bar: the echo it is labelled with, the side of the ground line it grows from, and its drawing height. */
export interface HaveBar {
	readonly key: string
	readonly text: string
	readonly side: "have" | "owe"
	readonly size: number
}

/** One owner's group: the bars it draws, and the echoes of the ones past the cap. */
export interface HaveGroup {
	readonly owner: SetupOwner
	readonly bars: readonly HaveBar[]
	readonly more: readonly string[]
}

/** The picture's groups, the CLI's net worth line after a save, and the summary a screen reader reads. */
export interface HaveScene {
	readonly groups: readonly HaveGroup[]
	readonly netWorth: string | null
	readonly summary: readonly string[]
}

/** One bar before its height is scaled: its amount as the drawing number and the owner it belongs to. */
interface BarValue {
	readonly key: string
	readonly text: string
	readonly side: "have" | "owe"
	readonly owner: SetupOwner
	readonly amount: number
}

/** One bar, or null while its name is empty or its amount is not a number `typedAmount` reads. */
function barOf(
	key: string,
	name: string,
	amount: string | null,
	side: "have" | "owe",
	owner: SetupOwner,
): BarValue | null {
	if (name.trim() === "" || amount === null) return null
	const plain = typedAmount(amount)
	if (plain === null) return null
	return {
		key,
		text: haveEcho(name, amount, side),
		side,
		owner,
		amount: Math.abs(toChartNumber(plain)),
	}
}

function drawnBar(bar: HaveBar & { readonly owner: SetupOwner }): HaveBar {
	return { key: bar.key, text: bar.text, side: bar.side, size: bar.size }
}

/** The picture's groups, and the net worth line only while nothing is unsaved. */
export function haveScene(
	answers: HaveAnswers,
	total: CurrencyTotal | null,
	changed: boolean,
	hasPartner: boolean,
): HaveScene {
	const values = [
		...answers.listed.flatMap((row) => {
			const bar = barOf(row.id, row.name, row.amount, row.side, hasPartner ? row.owner : "me")
			return bar === null ? [] : [bar]
		}),
		...answers.rows.flatMap((row) => {
			const side = tileOf(row.tile).side
			const bar = barOf(row.key, row.name, row.value, side, hasPartner ? row.owner : "me")
			return bar === null ? [] : [bar]
		}),
	]
	const highest = Math.max(0, ...values.map((bar) => bar.amount))
	const bars = values.map((bar) => ({
		key: bar.key,
		text: bar.text,
		side: bar.side,
		owner: bar.owner,
		size: highest === 0 ? 0 : Math.round((bar.amount / highest) * 100),
	}))
	const owners: readonly SetupOwner[] = hasPartner ? ["me", "shared", "partner"] : ["me"]
	const groups = owners.flatMap((owner) => {
		const own = bars.filter((bar) => bar.owner === owner)
		if (owner === "shared" && own.length === 0) return []
		return [
			{
				owner,
				bars: own.slice(0, HAVE_GROUP_CAP).map(drawnBar),
				more: own.slice(HAVE_GROUP_CAP).map((bar) => bar.text),
			},
		]
	})
	const netWorth = changed || total === null ? null : netWorthLine(total.amount)
	return {
		groups,
		netWorth,
		summary: [
			...groups.flatMap((group) => [...group.bars.map((bar) => bar.text), ...group.more]),
			...(netWorth === null ? [] : [netWorth]),
		],
	}
}
