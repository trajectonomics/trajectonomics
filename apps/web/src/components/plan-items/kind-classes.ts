import type { ItemTone } from "../../lib/view/plan-items/kind"

/** The soft background of an item card, by the tone the view model decides. */
export const TINT_CLASS: Readonly<Record<ItemTone, string>> = {
	success: "bg-success-soft",
	warning: "bg-warning-soft",
	accent: "bg-accent-soft",
}

/** The left edge of a Flow's card, by the tone the view model decides. */
export const EDGE_CLASS: Readonly<Record<ItemTone, string>> = {
	success: "border-l-success",
	warning: "border-l-warning",
	accent: "border-l-accent",
}
