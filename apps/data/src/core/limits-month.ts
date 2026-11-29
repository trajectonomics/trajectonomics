import type { LimitEstimate, Measure, ModelLimitEstimate } from "./limits"

const WEEK_DAYS = 7
const MONTH_DAYS = 30

/** A week's estimate scaled to 30 days for a plan whose vendor states no monthly window. */
export function monthFromWeek(week: LimitEstimate | null): LimitEstimate | null {
	if (week === null) return null
	const scale = (value: number): number => (value * MONTH_DAYS) / WEEK_DAYS
	const cents = (value: number): number => Math.round(scale(value) * 100) / 100
	const tokens = (value: number): number => Math.floor(scale(value))
	const measure = (entry: Measure): Measure => ({
		value: tokens(entry.value),
		low: tokens(entry.low),
		high: entry.high === null ? null : tokens(entry.high),
	})
	const usd = (entry: Measure | null): Measure | null =>
		entry === null
			? null
			: {
					value: cents(entry.value),
					low: cents(entry.low),
					high: entry.high === null ? null : cents(entry.high),
				}
	const model = (entry: ModelLimitEstimate): ModelLimitEstimate => ({
		model: entry.model,
		tokens: tokens(entry.tokens),
		low: tokens(entry.low),
		high: entry.high === null ? null : tokens(entry.high),
		processed: measure(entry.processed),
		usd: usd(entry.usd),
		points: entry.points,
		readings: entry.readings,
		rough: entry.rough,
		derived: true,
		...(entry.projected === true ? { projected: true } : {}),
	})
	return {
		tokens: tokens(week.tokens),
		low: tokens(week.low),
		high: week.high === null ? null : tokens(week.high),
		processed: measure(week.processed),
		usd: usd(week.usd),
		points: week.points,
		readings: week.readings,
		rough: week.rough,
		derived: true,
		// The mix is a share of this week, and scaling every figure by the same factor leaves it as it was.
		mix: week.mix,
		byModel: week.byModel.map(model),
	}
}
