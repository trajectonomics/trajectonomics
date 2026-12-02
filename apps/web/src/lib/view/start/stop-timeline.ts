/**
 * The Stop and Your life timeline (design PR 12 §3.2): one lane per adult from Today to their life's end, the work and
 * free segments around the household stop, and the marks the CLI or the form states. Pure: months are labels placed on
 * a line, and no money is read.
 */
import { formatMonth } from "../../format/date"
import { axisOf, coversOf, place } from "./stop-timeline-geometry"
import { belowMarks, sentenceOf, stopMarkOf } from "./stop-timeline-marks"
import { laneOf } from "./stop-timeline-parts"
import { summaryLines } from "./stop-timeline-summary"
import { stopShort } from "./stop-words"
import type { ScenePerson } from "./you-scene"

/** One adult the timeline draws: their person, birth month, plan end and whether they earn. */
export interface TimelineAdult {
	readonly person: ScenePerson
	readonly born: string
	readonly lifeExpectancy: number
	readonly lifeEnd: string | null
	readonly earns: boolean
}

/** Everything the timeline states, all of it from the CLI or the form. */
export interface TimelineInput {
	readonly asOf: string
	readonly adults: readonly TimelineAdult[]
	readonly stop: { readonly age: number; readonly month: string; readonly fromCli: boolean } | null
	readonly fi: { readonly month: string } | null
	readonly runsOut: string | null
	readonly horizon: string | null
}

/** One piece of a lane's track, positioned in percent of the axis. */
export interface TimelineSegment {
	readonly key: string
	readonly left: number
	readonly width: number
	readonly kind: "work" | "free-solid" | "free-open" | "free-after" | "empty"
	readonly text: string | null
}

/** One adult's lane: the person, their segments, the track's end, its label and the stop-line badge. */
export interface TimelineLane {
	readonly id: string
	readonly person: ScenePerson
	readonly segments: readonly TimelineSegment[]
	/** Where the person's track ends, in percent. */
	readonly end: number
	readonly endLabel: string
	readonly badge: string | null
}

/** One mark on the axis: its label, its place, and how the drawing words it. */
export interface TimelineMark {
	readonly key: "today" | "stop" | "fi" | "runsOut"
	readonly label: string
	readonly x: number
	readonly align: "left" | "center" | "right"
	readonly line: string
	readonly text: string
}

/** The drawing, the sentence under it, the strip note and the screen reader's summary. */
export interface StopTimeline {
	readonly lanes: readonly TimelineLane[]
	readonly stopMark: TimelineMark | null
	readonly below: readonly TimelineMark[]
	readonly sentence: string | null
	readonly strip: string | null
	readonly summary: readonly string[]
}

/** The horizon's x when a saved plan's free lane is cut short of the axis's last life end, else null. */
function horizonCutX(input: TimelineInput, left: number, right: number): number | null {
	if (input.stop?.fromCli !== true || input.runsOut !== null || input.horizon === null) return null
	if (coversOf(input, right)) return null
	return place(input.horizon.slice(0, 7), left, right)
}

/** The timeline of the stop age, the CLI's FI and run-out, and each adult's own dates. */
export function stopTimeline(input: TimelineInput): StopTimeline {
	const { left, right } = axisOf(input)
	const at = (month: string): number => place(month, left, right)
	const stopX = input.stop === null ? 0 : at(input.stop.month)
	const runsOutX = input.runsOut === null ? null : at(input.runsOut.slice(0, 7))
	const cutX = horizonCutX(input, left, right)
	const lanes = input.adults.map((adult) =>
		laneOf(adult, input, stopX, runsOutX, cutX, left, right),
	)
	return {
		lanes,
		stopMark: stopMarkOf(input),
		below: belowMarks(input),
		sentence: sentenceOf(input),
		strip: input.stop === null ? null : stopShort(input.stop.age, formatMonth(input.stop.month)),
		summary: summaryLines(input, lanes),
	}
}
