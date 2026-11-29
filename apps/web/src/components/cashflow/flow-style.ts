import type { FlowKind } from "../../lib/chart/flow"

/**
 * The fill of each kind of band, from the brand's Semantic Token Roles. Money the year brings in is green and
 * money it pays out is orange; each group keeps its own strength, so a reader can tell the groups apart
 * without the labels. Unmet money is a dashed outline with no fill, so a Shortfall reads as a gap rather than
 * as one more source.
 */
export const FLOW_FILL: Readonly<Record<FlowKind, string>> = {
	income: "fill-success/70",
	payout: "fill-success/40",
	employer: "fill-success/50",
	withdrawal: "fill-success/60",
	drawn: "fill-success",
	refund: "fill-success/50",
	unmet: "fill-none stroke-destructive [stroke-dasharray:4_3]",
	tax: "fill-accent/30",
	spending: "fill-accent/85",
	saving: "fill-accent/60",
	"left-over": "fill-accent/40",
}
