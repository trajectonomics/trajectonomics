import { toChartNumber } from "../../chart"
import type { TaxBracket, TaxYear } from "../../contract"
import { isAboveZero } from "../../format"
import { rateWords } from "./rate-words"

const MIN_HEIGHT_PX = 22
const TOP_WIDTH_PCT = 45

/** One bracket of the pyramid, lowest first, with the drawing numbers the component places it by. */
export interface PyramidBand {
	readonly key: string
	readonly rate: string
	readonly from: string
	readonly upTo: string | null
	readonly income: string
	readonly tax: string
	readonly h: number
	readonly w: number
	readonly fill: number
	readonly reached: boolean
	readonly top: boolean
}

/** The selected year's brackets stacked lowest first, with the CLI's two rates beside them. */
export interface TaxPyramid {
	readonly bands: readonly PyramidBand[]
	readonly topRate: string | null
	readonly share: string | null
	readonly empty: boolean
}

/** Each bracket's span for drawing; the open top bracket takes the one below it. */
function spansOf(brackets: readonly TaxBracket[]): readonly number[] {
	const spans: number[] = []
	brackets.forEach((bracket, index) => {
		const span =
			bracket.upTo === null
				? (spans[index - 1] ?? 0)
				: toChartNumber(bracket.upTo) - toChartNumber(bracket.from)
		spans.push(Math.max(0, span))
	})
	return spans
}

/** Proportional heights with a floor, scaled so the whole stack fits `total`. */
function heightsOf(spans: readonly number[], total: number): readonly number[] {
	const count = spans.length
	if (count === 0) return []
	const base = Math.min(MIN_HEIGHT_PX, total / count)
	const spare = Math.max(0, total - base * count)
	const sum = spans.reduce((acc, span) => acc + span, 0)
	return spans.map(
		(span) => Math.round((base + (sum === 0 ? 0 : (span / sum) * spare)) * 100) / 100,
	)
}

function fillOf(bracket: TaxBracket, span: number): number {
	if (!isAboveZero(bracket.income)) return 0
	if (bracket.upTo === null) return 1
	if (span === 0) return 0
	return Math.min(1, Math.max(0, toChartNumber(bracket.income) / span))
}

/**
 * The year's brackets as a pyramid, or null for a hand-written Levy that states no brackets. Figures printed on it
 * are the CLI's strings; the spans, heights and widths only place marks (web ADR 0002).
 */
export function taxPyramid(year: TaxYear, total = 240): TaxPyramid | null {
	const brackets = year.brackets
	if (brackets === undefined) return null
	const spans = spansOf(brackets)
	const heights = heightsOf(spans, total)
	const top = Math.max(
		0,
		brackets.findLastIndex((bracket) => isAboveZero(bracket.income)),
	)
	const bands = brackets.map((bracket, index): PyramidBand => {
		const width =
			brackets.length === 1 ? 100 : 100 - (index / (brackets.length - 1)) * (100 - TOP_WIDTH_PCT)
		return {
			key: `${index}-${bracket.from}-${bracket.rateBps}`,
			rate: rateWords(bracket.rateBps),
			from: bracket.from,
			upTo: bracket.upTo,
			income: bracket.income,
			tax: bracket.tax,
			h: heights[index] ?? 0,
			w: Math.round(width * 100) / 100,
			fill: fillOf(bracket, spans[index] ?? 0),
			reached: isAboveZero(bracket.income),
			top: index === top,
		}
	})
	return {
		bands,
		topRate: year.marginalRateBps === undefined ? null : rateWords(year.marginalRateBps),
		share: year.effectiveRateBps === undefined ? null : rateWords(year.effectiveRateBps),
		empty: bands.every((band) => !band.reached),
	}
}
