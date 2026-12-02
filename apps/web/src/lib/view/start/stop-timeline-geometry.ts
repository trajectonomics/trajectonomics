/**
 * The Stop timeline's x axis (design PR 12 §3.2): whole months from the As-of to the latest adult end, placed in
 * percent and clamped to the line. Pure: labels and integers, no money.
 */
import { stopMonth } from "./stop"
import type { TimelineAdult, TimelineInput } from "./stop-timeline"

/** A month's place on the axis: the year and month counted as whole months. */
export function monthIndex(month: string): number {
	return Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1
}

/** Where a month sits in percent of the axis, clamped to 0..100 and rounded to one decimal. */
export function place(month: string, left: number, right: number): number {
	const span = right - left
	if (span <= 0) return 0
	const raw = ((monthIndex(month) - left) / span) * 100
	return Math.round(Math.min(100, Math.max(0, raw)) * 10) / 10
}

/** Whether a month is inside the axis, so its mark is drawn. */
export function inside(month: string, left: number, right: number): boolean {
	const index = monthIndex(month)
	return index >= left && index <= right
}

/** The month a person's lane ends: the CLI's life end, else the echo of their life expectancy. */
export function endMonthOf(adult: TimelineAdult): string {
	return adult.lifeEnd === null
		? stopMonth(adult.born, adult.lifeExpectancy)
		: adult.lifeEnd.slice(0, 7)
}

/** Whether the CLI stated a run-out inside the axis, so its mark and summary are drawn. */
export function runsOutDrawn(input: TimelineInput, left: number, right: number): boolean {
	return (
		input.stop?.fromCli === true &&
		input.runsOut !== null &&
		inside(input.runsOut.slice(0, 7), left, right)
	)
}

/** Whether the projection's horizon reaches the axis's right edge, so the CLI projected the whole plan. */
export function coversOf(input: TimelineInput, right: number): boolean {
	return input.horizon !== null && monthIndex(input.horizon.slice(0, 7)) >= right
}

/** The calendar year a month index falls in. */
export function yearOf(index: number): number {
	return Math.floor(index / 12)
}

/** The axis: the As-of's month on the left, the latest adult end on the right. */
export function axisOf(input: TimelineInput): { readonly left: number; readonly right: number } {
	const left = monthIndex(input.asOf.slice(0, 7))
	const ends = input.adults.map((adult) => monthIndex(endMonthOf(adult)))
	return { left, right: Math.max(left, ...ends) }
}
