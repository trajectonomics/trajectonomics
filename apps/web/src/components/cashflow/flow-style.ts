import type { FlowKind } from "../../lib/chart/flow"
import { useFills } from "../../lib/view/cashflow/flow-colour"

/**
 * The fill of each kind of source band, from the brand's Semantic Token Roles. Money the year brings in is green;
 * unmet money is a dashed outline with no fill, so a Shortfall reads as a gap rather than as one more source.
 * Uses on the right take their own colour from `bandFill`, and links keep the fill's strength.
 * Every diluted step clears 3:1 on cream (#faf7f0) — success from /70, accent from /75 — keeping its old order
 * above that floor, so the steps still differ without any band fading under the boundary.
 */
export const FLOW_FILL: Readonly<Record<FlowKind, string>> = {
	income: "fill-success/85",
	payout: "fill-success/70",
	employer: "fill-success/75",
	withdrawal: "fill-success/80",
	drawn: "fill-success",
	refund: "fill-success/75",
	unmet: "fill-none stroke-destructive [stroke-dasharray:4_3]",
	tax: "fill-accent/75",
	spending: "fill-accent/90",
	saving: "fill-accent/85",
	"left-over": "fill-accent/80",
}

export const FLOW_LINK_OPACITY: Readonly<Record<FlowKind, number>> = {
	income: 0.85,
	payout: 0.7,
	employer: 0.75,
	withdrawal: 0.8,
	drawn: 1,
	refund: 0.75,
	unmet: 1,
	tax: 0.75,
	spending: 0.9,
	saving: 0.85,
	"left-over": 0.8,
}

/** Each use's fill by its key, from the uses a layout draws in the CLI's order; the sources are left out. */
export function useFillsOf(
	items: readonly { readonly side: string; readonly key: string; readonly kind: FlowKind }[],
): ReadonlyMap<string, string> {
	return useFills(items.filter((item) => item.side === "use"))
}

/** A use's own fill, or the kind's fill for a source. */
export function bandFill(kind: FlowKind, key: string, fills: ReadonlyMap<string, string>): string {
	return fills.get(key) ?? FLOW_FILL[kind]
}

/** A use's link strength, so its own colour reads through; a source's link keeps its fill's strength. */
export function linkOpacity(
	kind: FlowKind,
	key: string,
	fills: ReadonlyMap<string, string>,
): number | undefined {
	return fills.has(key) ? FLOW_LINK_OPACITY[kind] : undefined
}
