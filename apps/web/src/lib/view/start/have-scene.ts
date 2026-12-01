/**
 * The picture step Have & owe draws: one bar per Account grouped under its owner, assets above one ground line and
 * debts below it. A listed Account's sign decides its side: an overdrawn asset and an overpaid debt cross the ground.
 * Pure: heights scale the absolute amounts for drawing only, and the net worth line is the CLI's own figure.
 */
import type { CurrencyTotal } from "../../contract"
import type { HaveAnswers } from "./have"
import { barOf, drawn } from "./have-bars"
import { netWorthLine } from "./have-words"
import { tileOf } from "./tiles"
import type { SetupOwner } from "./you"

/** The most bars one owner's group draws on each side of the ground; the rest are stated as text under the picture. */
export const HAVE_GROUP_CAP = 8

/** One bar: the echo it is labelled with, the side of the ground line it grows from, and its drawing height. */
export interface HaveBar {
	readonly key: string
	readonly text: string
	readonly side: "have" | "owe"
	readonly size: number
}

/** One owner's group: the bars it draws on both sides, each side at most {@link HAVE_GROUP_CAP}. */
export interface HaveGroup {
	readonly owner: SetupOwner
	readonly bars: readonly HaveBar[]
}

/** The groups, the bars past a cap, the CLI's net worth line after a save, and the screen reader's summary. */
export interface HaveScene {
	readonly groups: readonly HaveGroup[]
	/** The bars past a group's cap: every asset first, then every debt, each with its echo. */
	readonly overflow: readonly string[]
	readonly netWorth: string | null
	readonly summary: readonly string[]
}

/** Every bar the answers draw, before any size is scaled. */
function valuesOf(answers: HaveAnswers, hasPartner: boolean) {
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

/** The picture's groups, its overflow lines, and the net worth line only while nothing is unsaved. */
export function haveScene(
	answers: HaveAnswers,
	total: CurrencyTotal | null,
	changed: boolean,
	hasPartner: boolean,
): HaveScene {
	const values = valuesOf(answers, hasPartner)
	const highest = Math.max(0, ...values.map((bar) => bar.amount))
	const sized = values.map((bar) => ({
		...bar,
		size: highest === 0 ? 0 : Math.round((bar.amount / highest) * 100),
	}))
	const owners: readonly SetupOwner[] = hasPartner ? ["me", "shared", "partner"] : ["me"]
	const owned = owners.flatMap((owner) => {
		const own = sized.filter((bar) => bar.owner === owner)
		if (owner === "shared" && own.length === 0) return []
		const have = own.filter((bar) => bar.side === "have")
		const owe = own.filter((bar) => bar.side === "owe")
		return [{ owner, have, owe }]
	})
	const groups = owned.map(({ owner, have, owe }) => ({
		owner,
		bars: [...have.slice(0, HAVE_GROUP_CAP), ...owe.slice(0, HAVE_GROUP_CAP)].map(drawn),
	}))
	const overflow = [
		...owned.flatMap(({ have }) => have.slice(HAVE_GROUP_CAP).map((bar) => bar.text)),
		...owned.flatMap(({ owe }) => owe.slice(HAVE_GROUP_CAP).map((bar) => bar.text)),
	]
	const netWorth = changed || total === null ? null : netWorthLine(total.amount)
	return {
		groups,
		overflow,
		netWorth,
		summary: [
			...groups.flatMap((group) => group.bars.map((bar) => bar.text)),
			...overflow,
			...(netWorth === null ? [] : [netWorth]),
		],
	}
}
