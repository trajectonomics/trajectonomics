/** The kinds of bar in a waterfall: totals stand on zero, steps walk from the running level, a result stands on zero with no link in. */
export type WaterfallKind = "total" | "step" | "left" | "unmet" | "result"

/** One bar of a waterfall, from a Read: `amount` is the CLI's string, `value` only places the bar. */
export interface WaterfallEntry {
	readonly kind: WaterfallKind
	readonly key: string
	readonly name: string
	readonly amount: string
	readonly value: number
}

/** One bar's place and words, after layout. */
export interface WaterfallColumn {
	readonly x: number
	readonly y: number
	readonly w: number
	readonly h: number
	readonly kind: WaterfallKind
	readonly key: string
	readonly name: string
	readonly amount: string
}

/** A dashed level between two neighbouring bars. */
export interface WaterfallConnector {
	readonly x1: number
	readonly y1: number
	readonly x2: number
	readonly y2: number
}
