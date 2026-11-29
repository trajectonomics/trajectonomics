/**
 * The hosted Demo's twin of `lib/view/cashflow/year-start.ts` (web ADR 0036, §6). Its years start in January:
 * the setting is fenced off, so no stored month exists there and there is nothing to explain.
 */
import type { YearStartView } from "../lib/view/cashflow/year-start"

/** The hosted Demo always groups Cash flow's years from January, with no note. */
export function yearStartFor(_search: string, _stored: number): YearStartView {
	return { yearStart: 1, demoNote: false }
}
