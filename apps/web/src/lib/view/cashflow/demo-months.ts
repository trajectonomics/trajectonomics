/**
 * The quiet note a Cash flow month gets when the built-in Demo holds only its first year's months (web ADR 0047).
 * The link opens the same address in Year view; `SiteLink` keeps `at` and `demo`. Pure: text and the run's own rows.
 */
import type { ProjectionRun } from "../../contract"
import { formatMonth } from "../../format/date"
import { monthSpans } from "./span"

/** The words and the link of the Demo's missing months. */
export interface DemoMonthsNote {
	readonly sentence: string
	readonly link: string | null
	readonly href: string
}

/** The note for one month: the run's last month span states where the Demo stops, and the year the link opens. */
export function demoMonthsNote(run: ProjectionRun, month: string): DemoMonthsNote {
	const href = "/cash-flow/?span=year"
	const last = monthSpans(run).at(-1)
	if (last?.month == null)
		return { sentence: "The demo has no months to show here.", link: null, href }
	const end = formatMonth(last.month)
	const next = Math.max(Number(last.month.slice(0, 4)) + 1, Number(month.slice(0, 4)))
	return {
		sentence: `The demo has months up to ${end}. Your own plan shows every month.`,
		link: `See ${next} as a year →`,
		href,
	}
}
