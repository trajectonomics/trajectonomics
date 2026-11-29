/**
 * The Cash flow page's sentences under a Reporting span's focus (web ADR 0036 §1). Pure: every month and
 * date is written from the text the CLI gave, with no clock and no arithmetic on money.
 */
import { formatDate, formatMonth } from "../../format"
import type { Unit } from "./words"

/** The span line under a focus: the span's own dates, with a partial mark (web ADR 0036 §1). */
export function spanSentence(
	from: string,
	to: string,
	partial: boolean,
	unit: Unit = "year",
): string {
	return `${formatDate(from)} to ${formatDate(to)}${partial ? `, a partial ${unit}` : ""}.`
}

/**
 * The As-of month is shown as the next one when it holds no money and the plan goes on. A viewing month
 * before the plan starts is named first, then the same sentence about the days left in the As-of month.
 */
export function skippedSentence(
	viewing: string,
	asOfMonth: string,
	days: number,
	shown: string,
): string {
	const left = days === 1 ? "one day" : `${days} days`
	const core = `${formatMonth(asOfMonth)} has ${left} left in the plan, so this is ${formatMonth(shown)}.`
	return viewing < asOfMonth ? `${formatMonth(viewing)} is before the plan starts. ${core}` : core
}
