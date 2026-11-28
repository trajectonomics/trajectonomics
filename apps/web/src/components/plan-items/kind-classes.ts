import type { ItemTone } from "../../lib/view/plan-items/kind"

/** The left edge of an item card, by the kind the view model reads: the same colours Cash flow and Net worth give money in, money out, assets and debts. */
export const EDGE_CLASS: Readonly<Record<ItemTone, string>> = {
	in: "border-l-success",
	out: "border-l-accent",
	asset: "border-l-chart-1",
	debt: "border-l-chart-5",
}
