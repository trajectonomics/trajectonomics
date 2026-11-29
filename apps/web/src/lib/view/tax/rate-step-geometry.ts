import { toChartNumber } from "../../chart"
import type { TaxBracket } from "../../contract"
import { isAboveZero } from "../../format"
import type { RateStep } from "./rate-steps"
import { rateWords } from "./rate-words"

export const round2 = (value: number): number => Math.round(value * 100) / 100

const pct = (value: number): number => round2(Math.min(1, Math.max(0, value)))
const percent = (value: number): number => round2(Math.min(1, Math.max(0, value)) * 100)
const alignOf = (centre: number): "start" | "middle" | "end" =>
	centre < 6 ? "start" : centre > 94 ? "end" : "middle"

function fillOf(bracket: TaxBracket, from: number, edge: number): number {
	if (!isAboveZero(bracket.income)) return 0
	// An open bracket ends at the income unless it was widened to stay visible: it is shaded up to the income.
	const span = edge - from
	return span <= 0 ? 0 : pct(toChartNumber(bracket.income) / span)
}

/** One bracket placed on the axis: x, width and height are percents, fill is a share of the step's width. */
export function stepOf(
	bracket: TaxBracket,
	index: number,
	domain: number,
	top: number,
	m: number,
): RateStep {
	const from = toChartNumber(bracket.from)
	const edge = bracket.upTo === null ? domain : toChartNumber(bracket.upTo)
	const flat = domain <= 0
	const x = flat ? 0 : percent(from / domain)
	const width = flat ? 100 : percent((edge - from) / domain)
	const fill = flat ? 0 : fillOf(bracket, from, edge)
	return {
		key: `${index}-${bracket.from}-${bracket.rateBps}`,
		rate: rateWords(bracket.rateBps),
		from: bracket.from,
		upTo: bracket.upTo,
		income: bracket.income,
		tax: bracket.tax,
		x,
		width,
		height: top === 0 ? 0 : round2((bracket.rateBps / top) * 100),
		fill,
		reached: isAboveZero(bracket.income),
		marginal: index === m,
		label: width >= 9 || index === m,
		align: alignOf(x + width / 2),
	}
}

/** The candidate label of a bracket's upper edge, left out when the axis has no span. */
export function edgeOf(
	step: { readonly key: string; readonly upTo: string | null },
	domain: number,
): { key: string; amount: string; x: number } | null {
	if (step.upTo === null || domain <= 0) return null
	return { key: step.key, amount: step.upTo, x: percent(toChartNumber(step.upTo) / domain) }
}
