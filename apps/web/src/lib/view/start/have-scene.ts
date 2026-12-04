/**
 * The picture step Have & owe draws: one bar per Account grouped under its owner, assets to the right of one zero line
 * and debts to its left. A listed Account's sign decides its side: an overdrawn asset and an overpaid debt cross it.
 * Pure: widths scale the absolute amounts for drawing only, and the net worth line is the CLI's own figure.
 */
import type { CurrencyTotal } from "../../contract"
import type { HaveAnswers } from "./have"
import { type BarValue, barsOf, drawn } from "./have-bars"
import { haveEcho, netWorthLine, ownedLine } from "./have-words"
import { START_WORDS as W } from "./words"
import type { SetupOwner } from "./you"

/**
 * The most bars one owner's group draws on each side of the zero line: the largest ones, so they set the single scale.
 * The rest are stated as text under the picture.
 */
export const HAVE_GROUP_CAP = 8

/** One bar: its name and amount, the side of the zero line it grows to, and its width in percent of that half. */
export interface HaveBar {
	readonly key: string
	readonly name: string
	/** The picture's compact amount, truncated toward zero: "฿120k", "฿300k owed". */
	readonly amount: string
	/** The CLI's exact amount, which the screen reader's summary and the hover title keep. */
	readonly exact: string
	readonly side: "have" | "owe"
	readonly size: number
}

/** One owner's group and its heading: the bars it draws, each side at most {@link HAVE_GROUP_CAP}. */
export interface HaveGroup {
	readonly owner: SetupOwner
	readonly name: string
	readonly bars: readonly HaveBar[]
}

/** The names the holder's and the partner's groups are headed with. */
export interface HaveOwnerNames {
	readonly me: string
	readonly partner: string
}

/** The groups, the bars past a cap, the CLI's net worth line after a save, and the screen reader's summary. */
export interface HaveScene {
	readonly groups: readonly HaveGroup[]
	/** The bars past a group's cap, in the picture's order: every asset first, then every debt, each with its owner. */
	readonly overflow: readonly string[]
	readonly netWorth: string | null
	readonly summary: readonly string[]
}

/** One owner's bars split by side, the largest first, before the cap is taken. */
interface OwnedSides {
	readonly owner: SetupOwner
	readonly name: string
	readonly have: readonly BarValue[]
	readonly owe: readonly BarValue[]
}

/** A bar's line in words, with whose it is. */
function lineOf(owner: string, name: string, amount: string): string {
	return ownedLine(owner, haveEcho(name, amount))
}

/** A side's bars, the largest first so the drawn ones set the scale; equal amounts keep their listing order. */
function largestFirst(bars: readonly BarValue[]): readonly BarValue[] {
	return [...bars].sort((left, right) => right.magnitude - left.magnitude)
}

/** The bars one side of every group leaves past the cap, each with the owner it is stated under. */
function pastOf(
	groups: readonly OwnedSides[],
	side: "have" | "owe",
): readonly { readonly owner: string; readonly bar: BarValue }[] {
	return groups.flatMap((group) =>
		group[side].slice(HAVE_GROUP_CAP).map((bar) => ({ owner: group.name, bar })),
	)
}

/** The picture's groups, its overflow lines, and the net worth line only while nothing is unsaved. */
export function haveScene(
	answers: HaveAnswers,
	total: CurrencyTotal | null,
	changed: boolean,
	hasPartner: boolean,
	names: HaveOwnerNames,
): HaveScene {
	const values = barsOf(answers, hasPartner)
	const owners: readonly SetupOwner[] = hasPartner ? ["me", "shared", "partner"] : ["me"]
	const owned: readonly OwnedSides[] = owners.flatMap((owner) => {
		const own = values.filter((bar) => bar.owner === owner)
		if (owner === "shared" && own.length === 0) return []
		const name = owner === "shared" ? W.shared : names[owner]
		const have = largestFirst(own.filter((bar) => bar.side === "have"))
		const owe = largestFirst(own.filter((bar) => bar.side === "owe"))
		return [{ owner, name, have, owe }]
	})
	const capped = owned.map(({ owner, name, have, owe }) => ({
		owner,
		name,
		bars: [...have.slice(0, HAVE_GROUP_CAP), ...owe.slice(0, HAVE_GROUP_CAP)],
	}))
	// One scale for the whole picture, both sides: equal money draws equal length.
	const largest = Math.max(0, ...capped.flatMap((group) => group.bars.map((bar) => bar.magnitude)))
	const groups = capped.map((group) => ({
		...group,
		bars: group.bars.map((bar) => drawn(bar, largest)),
	}))
	const past = (["have", "owe"] as const).flatMap((side) => pastOf(owned, side))
	const netWorth = changed || total === null ? null : netWorthLine(total.amount)
	return {
		groups,
		overflow: past.map(({ owner, bar }) => lineOf(owner, bar.name, bar.amount)),
		netWorth,
		summary: [
			...groups.flatMap((group) =>
				group.bars.map((bar) => lineOf(group.name, bar.name, bar.exact)),
			),
			...past.map(({ owner, bar }) => lineOf(owner, bar.name, bar.exact)),
			...(netWorth === null ? [] : [netWorth]),
		],
	}
}
