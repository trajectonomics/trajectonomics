import { type SegmentSums, sumsBetween } from "./limits-measures"
import type { QuotaReading } from "./limits-readings"
import type { MeterHour } from "./meter-hours"

/**
 * How much of a meter window one model must be before that window measures the model on its own.
 * A window with a 90% model still moves every model's meter, so the whole window's tokens count
 * toward that model's own estimate.
 */
export const SOLO_SHARE = 0.9

type Winner = { model: string; share: number }

const dominates = (share: number, winner: Winner | null): boolean =>
	share >= SOLO_SHARE && (winner === null || share > winner.share)

/** Dollars decide a priced segment, uncached tokens one we could not price. */
function measureOf(sums: SegmentSums): { priced: boolean; total: number } {
	if (sums.usd !== null && sums.usd > 0) return { priced: true, total: sums.usd }
	return { priced: false, total: sums.uncached }
}

/** The one model that dominated a segment, or null. */
export function soloModel(sums: SegmentSums): string | null {
	const { priced, total } = measureOf(sums)
	if (total <= 0) return null
	let winner: Winner | null = null
	for (const [model, sum] of Object.entries(sums.models)) {
		const value = priced ? sum.usd : sum.uncached
		if (value === null) continue
		const share = value / total
		if (dominates(share, winner)) winner = { model, share }
	}
	return winner?.model ?? null
}

/** One contiguous solo run inside a mixed reset period. */
export type SoloRun = {
	model: string
	first: QuotaReading
	last: QuotaReading
	readings: number
	moved: number
	sums: SegmentSums
}

type RunState = {
	model: string
	first: QuotaReading
	last: QuotaReading
	readings: number
}

function finalizeRun(run: RunState | null, hours: ReadonlyMap<number, MeterHour>): SoloRun | null {
	if (run === null) return null
	const moved = run.last.usedPct - run.first.usedPct
	if (moved <= 0) return null
	const sums = sumsBetween(hours, run.first.sampledAt, run.last.sampledAt)
	if (sums.uncached <= 0 || soloModel(sums) !== run.model) return null
	return { ...run, moved, sums }
}

function advanceRun(
	current: RunState | null,
	prev: QuotaReading,
	curr: QuotaReading,
	stepSums: SegmentSums,
): { next: RunState | null; finished: RunState | null } {
	if (stepSums.uncached <= 0) {
		if (curr.usedPct > prev.usedPct) return { next: null, finished: current }
		if (current === null) return { next: null, finished: null }
		return { next: { ...current, last: curr, readings: current.readings + 1 }, finished: null }
	}
	const stepModel = soloModel(stepSums)
	if (stepModel === null) return { next: null, finished: current }
	if (current !== null && current.model === stepModel) {
		return { next: { ...current, last: curr, readings: current.readings + 1 }, finished: null }
	}
	return {
		next: { model: stepModel, first: prev, last: curr, readings: 2 },
		finished: current,
	}
}

/**
 * Finds contiguous solo runs inside a mixed reset period: adjacent reading-to-reading steps where
 * one model was at least 90% of use merge into one run so intermediate rounding errors telescope.
 */
export function subPeriodSolos(
	hours: ReadonlyMap<number, MeterHour>,
	samples: readonly QuotaReading[],
): SoloRun[] {
	const runs: SoloRun[] = []
	let current: RunState | null = null
	for (let i = 0; i < samples.length - 1; i += 1) {
		const prev = samples[i]
		const curr = samples[i + 1]
		if (prev === undefined || curr === undefined) continue
		const stepSums = sumsBetween(hours, prev.sampledAt, curr.sampledAt)
		const { next, finished } = advanceRun(current, prev, curr, stepSums)
		const completed = finalizeRun(finished, hours)
		if (completed !== null) runs.push(completed)
		current = next
	}
	const trailing = finalizeRun(current, hours)
	if (trailing !== null) runs.push(trailing)
	return runs
}
