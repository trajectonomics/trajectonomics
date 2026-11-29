/**
 * Cash flow's effective Reporting-year start (web ADR 0036, §6). Pure: the address and the stored month come
 * from the caller. The Demo holds January years only, so a stored other month is said to be ignored there.
 */
import { isDemo } from "../snapshot-url"

/** The month to group years from, and whether the Demo's January needs an explanation. */
export interface YearStartView {
	readonly yearStart: number
	readonly demoNote: boolean
}

/** The viewer's month on their own plan; January, with a note when the setting is ignored, on the Demo. */
export function yearStartFor(search: string, stored: number): YearStartView {
	return isDemo(search)
		? { yearStart: 1, demoNote: stored !== 1 }
		: { yearStart: stored, demoNote: false }
}
