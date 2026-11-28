/** The tone and the icon a plan item's card wears, from the kind the CLI states. A component only places them. */
import type { IconName } from "../routes"

/**
 * The colour an item card's kind wears: money in, money out, an asset or a debt. It names a kind, never a state:
 * owning an asset is not a success, and a loan is not a warning.
 */
export type ItemTone = "in" | "out" | "asset" | "debt"

/** The colour of one Flow's card: money in for income, money out for an expense. */
export function flowTone(kind: "income" | "expense"): ItemTone {
	return kind === "income" ? "in" : "out"
}

/** The colour of one Account's card: an asset's, or a debt's for a liability. */
export function accountTone(kind: "asset" | "liability"): ItemTone {
	return kind === "asset" ? "asset" : "debt"
}

/** A home or car is an asset. */
export const ASSET_TONE: ItemTone = "asset"

/** A loan is a debt. */
export const LOAN_TONE: ItemTone = "debt"

/** The icon of one Account's card: an up trend for an asset, a down one for a liability. */
export function accountIcon(kind: "asset" | "liability"): IconName {
	return kind === "asset" ? "trending-up" : "trending-down"
}

/** A home or car draws the navigation's house. */
export const ASSET_ICON: IconName = "house"

/** A loan draws a down trend: neutral, and never the warning triangle that marks a check to make. */
export const LOAN_ICON: IconName = "trending-down"
