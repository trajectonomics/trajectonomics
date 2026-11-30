import { type ExportOptions, exportSvg } from "../lib/bar-export"
import { WINDOW_PHRASE } from "../lib/bar-words"
import type { PlanBar } from "../lib/plan-bars"
import type { LimitsView } from "../lib/plan-model-bars"
import { PLAN_UNITS, type PlanUnit } from "../lib/plan-unit"
import type { PeakWindowKey } from "../lib/types"
import { readColours, svgToPng } from "./chart-share"

/** What one Limits chart looks like when it is saved or shared. */
export type ChartShareState = {
	bars: readonly PlanBar[]
	view: LimitsView
	window: PeakWindowKey
	unit: PlanUnit
	day: string
	takeaway: string
}

const ESTIMATE_NOTE =
	"Checkered: scaled from the tier we measured, by the vendor's stated multiplier"
const ROUGH_NOTE = "Faded: barely used. Few meter readings, so the error is wide."

/** The words and colours the exported picture carries, from the same bars the chart draws. */
export function chartOptions(state: ChartShareState): ExportOptions {
	const { bars, view, window, unit, day } = state
	const name = view === "model" ? "Single-model limit" : "My real mix"
	const period = WINDOW_PHRASE[window]
	const measure = PLAN_UNITS.find((choice) => choice.unit === unit)?.label ?? "With cache"
	return {
		title: `${name} · ${period} · ${measure}`,
		subtitle: `As of ${day} · my real usage, not a benchmark`,
		source: "trajectonomics.com/data",
		notes: [
			...(bars.some((bar) => bar.scaledFrom !== null) ? [ESTIMATE_NOTE] : []),
			...(bars.some((bar) => bar.rough) ? [ROUGH_NOTE] : []),
		],
		colours: readColours(),
	}
}

/** The file name a reader saves: one name per view, window, unit and as-of day. */
export function chartFilename(state: ChartShareState): string {
	return `trajectonomics-limits-${state.window}-${state.unit}-${state.day}.png`
}

/** The chart at twice its CSS size, ready for a download or a native share. */
export function chartPng(state: ChartShareState): Promise<Blob> {
	return svgToPng(exportSvg(state.bars, chartOptions(state)))
}

/** A person dismissing the native share sheet is not a failure. */
export function isShareAbort(error: unknown): boolean {
	return (
		typeof error === "object" && error !== null && "name" in error && error.name === "AbortError"
	)
}

/** Shares natively where possible; false means the component must show its link menu. */
export async function nativeShare(state: ChartShareState, url: string): Promise<boolean> {
	const data = { title: "Trajectonomics Data", text: state.takeaway, url }
	if (navigator.canShare !== undefined) {
		const file = new File([await chartPng(state)], chartFilename(state), { type: "image/png" })
		if (navigator.canShare({ files: [file] })) {
			await navigator.share({ ...data, files: [file] })
			return true
		}
	}
	if (navigator.share !== undefined) {
		await navigator.share(data)
		return true
	}
	return false
}
