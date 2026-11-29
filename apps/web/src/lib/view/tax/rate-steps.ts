import { toChartNumber } from "../../chart"
import type { TaxBracket, TaxYear } from "../../contract"
import { isAboveZero } from "../../format"
import { pickEdges, type RateEdge } from "./rate-edges"
import { edgeOf, round2, stepOf } from "./rate-step-geometry"
import { rateWords } from "./rate-words"

/** One bracket as a step: its rate's height, its span's width, and the share of it the income shaded. */
export interface RateStep {
	readonly key: string
	readonly rate: string
	readonly from: string
	readonly upTo: string | null
	readonly income: string
	readonly tax: string
	readonly x: number
	readonly width: number
	readonly height: number
	readonly fill: number
	readonly reached: boolean
	readonly marginal: boolean
	readonly label: boolean
	readonly align: "start" | "middle" | "end"
}

/** The drawn brackets and their axis, or null for a hand-written Levy that states no brackets. */
export interface RateSteps {
	readonly steps: readonly RateStep[]
	readonly edges: readonly RateEdge[]
	readonly marker: number
	readonly taxable: string | null
	readonly yourRate: string
	readonly topRate: string
	readonly share: string | null
	readonly next: { readonly amount: string; readonly rate: string } | null
}

function domainOf(bracket: TaxBracket): number {
	// The open top bracket ends at the income, but keeps at least 3% of the width so its step stays visible.
	if (bracket.upTo === null)
		return Math.max(
			toChartNumber(bracket.from) + toChartNumber(bracket.income),
			toChartNumber(bracket.from) / 0.97,
		)
	return toChartNumber(bracket.upTo)
}

function taxableOf(year: TaxYear): string | null {
	return year.walk?.taxableIncome ?? year.taxableIncome ?? null
}

function markerOf(step: RateStep, flat: boolean): number {
	if (flat) return 0
	return round2(step.x + step.fill * step.width)
}

function edgesOf(
	steps: readonly RateStep[],
	domain: number,
	flat: boolean,
	taxable: string | null,
	marker: number,
): RateEdge[] {
	const candidates = flat ? [] : steps.flatMap((step) => edgeOf(step, domain) ?? [])
	const marked = taxable === null || flat ? null : { amount: taxable, x: marker }
	return pickEdges(candidates, marked)
}

function roomOf(year: TaxYear, above: TaxBracket | undefined): RateSteps["next"] {
	if (year.toNextBracket === undefined || above === undefined) return null
	return { amount: year.toNextBracket, rate: rateWords(above.rateBps) }
}

/**
 * The year's brackets up to the one the income reached, as a stepped rate chart. Figures printed on it are
 * the CLI's strings; the percentages only place marks for drawing (web ADR 0002).
 */
export function rateSteps(year: TaxYear): RateSteps | null {
	const brackets = year.brackets
	if (brackets === undefined || brackets.length === 0) return null
	const last = brackets[brackets.length - 1]
	const shown = brackets.findLast((bracket) => isAboveZero(bracket.income)) ?? brackets[0]
	if (last === undefined || shown === undefined) return null
	const found = brackets.indexOf(shown)
	const domain = domainOf(shown)
	const flat = domain <= 0
	const steps = brackets
		.slice(0, found + 1)
		.map((bracket, index) => stepOf(bracket, index, domain, last.rateBps, found))
	const reached = steps[found]
	if (reached === undefined) return null
	const taxable = taxableOf(year)
	const marker = markerOf(reached, flat)
	return {
		steps,
		edges: edgesOf(steps, domain, flat, taxable, marker),
		marker,
		taxable,
		yourRate: rateWords(year.marginalRateBps ?? shown.rateBps),
		topRate: rateWords(last.rateBps),
		share: year.effectiveRateBps === undefined ? null : rateWords(year.effectiveRateBps),
		next: roomOf(year, brackets[found + 1]),
	}
}
