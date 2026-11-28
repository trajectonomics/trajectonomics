/** The tone and the icon a plan item's card wears, from the kind the CLI states. A component only places them. */
import type { IconName } from "../routes"

/**
 * The tone of an item card's kind: success for money kept or coming in, warning for a debt, accent for money
 * going out.
 */
export type ItemTone = "success" | "warning" | "accent"

/** The tone of one Flow's card: success for income, accent for an expense. */
export function flowTone(kind: "income" | "expense"): ItemTone {
	return kind === "income" ? "success" : "accent"
}

/** The tone of one Account's card: success for an asset, warning for a liability. */
export function accountTone(kind: "asset" | "liability"): ItemTone {
	return kind === "asset" ? "success" : "warning"
}

/** A home or car is an asset, so its card wears the success tone. */
export const ASSET_TONE: ItemTone = "success"

/** A loan is a debt, so its card wears the warning tone. */
export const LOAN_TONE: ItemTone = "warning"

/** The icon of one Account's card: an up trend for an asset, a down one for a liability. */
export function accountIcon(kind: "asset" | "liability"): IconName {
	return kind === "asset" ? "trending-up" : "trending-down"
}

/** A home or car draws the navigation's house. */
export const ASSET_ICON: IconName = "house"

/** A loan draws a down trend: neutral, and never the warning triangle that marks a check to make. */
export const LOAN_ICON: IconName = "trending-down"
