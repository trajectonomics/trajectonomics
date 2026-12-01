/** The Stop timeline's screen-reader summary (design PR 12 §3.2): the text equivalent of the drawing. Pure. */
import { formatMonth } from "../../format/date"
import { ageAtMonthEnd } from "./stop"
import type { TimelineAdult, TimelineInput, TimelineLane } from "./stop-timeline"
import {
	axisOf,
	coversOf,
	endMonthOf,
	inside,
	monthIndex,
	runsOutDrawn,
	yearOf,
} from "./stop-timeline-geometry"
import {
	fiSummary,
	laneSummary,
	laneSummaryNoStop,
	lastsAtLeastSummary,
	runsOutSummary,
} from "./stop-words"

/** One lane's summary line: work until the stop, or only the plan's end when nothing stops on it. */
function laneLine(
	adult: TimelineAdult,
	lane: TimelineLane | undefined,
	stop: TimelineInput["stop"],
): string {
	const endYear = Number(endMonthOf(adult).slice(0, 4))
	const free = lane?.segments.some((one) => one.kind !== "work" && one.kind !== "empty") === true
	if (!free || stop === null) {
		return laneSummaryNoStop(adult.person.name, adult.lifeExpectancy, endYear)
	}
	const age = adult.person.role === "holder" ? stop.age : ageAtMonthEnd(adult.born, stop.month)
	return laneSummary(adult.person.name, age, formatMonth(stop.month), adult.lifeExpectancy, endYear)
}

/** The text equivalent of the drawing: every lane, then the FI, run-out and horizon lines it draws. */
export function summaryLines(
	input: TimelineInput,
	lanes: readonly TimelineLane[],
): readonly string[] {
	const { left, right } = axisOf(input)
	const perLane = input.adults.map((adult, index) => laneLine(adult, lanes[index], input.stop))
	const fi =
		input.fi !== null && inside(input.fi.month, left, right)
			? fiSummary(formatMonth(input.fi.month))
			: null
	const runsOut =
		runsOutDrawn(input, left, right) && input.runsOut !== null
			? runsOutSummary(formatMonth(input.runsOut))
			: null
	const atLeast =
		input.stop?.fromCli === true &&
		input.runsOut === null &&
		!coversOf(input, right) &&
		input.horizon !== null
			? lastsAtLeastSummary(yearOf(monthIndex(input.horizon.slice(0, 7))))
			: null
	return [...perLane, ...[fi, runsOut, atLeast].flatMap((line) => (line === null ? [] : [line]))]
}
