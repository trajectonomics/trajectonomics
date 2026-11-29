import type { AssumedItem } from "../../contract"
import { withSearch } from "../links"
import type { AssumedGroup, AssumedSentence } from "./types"

/** The most steps Home's card names: the Plan page lists the rest. */
const STEPS = 3

export interface AssumedCardView {
	/** How many steps make the plan more accurate. */
	readonly count: number
	readonly sentences: readonly AssumedSentence[]
	/** The steps the card leaves out, shown as "+n more". */
	readonly more: number
	/** The list on the Plan page, with the address's query before the fragment. */
	readonly href: string
}

/** Home's card, or null when the plan assumes nothing, so the card is not drawn. */
export function assumedCard(
	items: readonly AssumedItem[],
	groups: readonly AssumedGroup[],
	search: string,
): AssumedCardView | null {
	if (items.length === 0 || groups.length === 0) return null
	return {
		count: groups.length,
		sentences: groups.slice(0, STEPS).map((group) => group.sentence),
		more: Math.max(0, groups.length - STEPS),
		href: `${withSearch("/projection/", search)}#assumed`,
	}
}
