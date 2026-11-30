import type { Measure } from "./types"

/** One model's share of a window's meter use, in each measure; absent from a shape-5 body. */
export type LimitMixEntry = {
	model: string
	tokens: number
	processed: number
	usd: number | null
}

/** One model's own estimate, measured on solo windows. */
export type ModelLimit = {
	model: string
	tokens: number
	low: number
	high: number | null
	processed: Measure
	usd: Measure | null
	points: number
	readings: number
	rough: boolean
	derived?: boolean
	/** Old API shape only: `modelBar` drops an entry flagged here, so it is never drawn. */
	projected?: boolean
}
