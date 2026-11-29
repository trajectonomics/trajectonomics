/** One figure a criterion compares (sim ADR 0012), as the form's choice: a named balance, the Accounts it sums, or a spending window. */
import type { ScenarioMetric } from "../../contract"

/** The form's word for the Accounts checklist, which names no fixed figure. */
export const ACCOUNTS_FIGURE = "accounts"

/** The figures a criterion names, in the order the form offers them after its blank choice. */
export const FIGURE_VALUES = [
	"netWorth",
	"accessibleNetWorth",
	"allAssets",
	"unlockedAssets",
	"liabilities",
	ACCOUNTS_FIGURE,
	"next12Months",
	"trailing12Months",
] as const

/** A figure as the draft holds it: the choice, and the Accounts it sums when the choice is the checklist. */
export interface FigureDraft {
	readonly figure: string
	readonly accounts: readonly string[]
}

/** The figure and Accounts a stored metric states, as the draft holds them. */
export function figureDraftOf(metric: ScenarioMetric): FigureDraft {
	if (typeof metric === "string") return { figure: metric, accounts: [] }
	if ("accounts" in metric) return { figure: ACCOUNTS_FIGURE, accounts: [...metric.accounts] }
	return { figure: metric.expenses, accounts: [] }
}

/** The metric a chosen figure states; the checklist takes the Accounts, and an unchosen figure states the named balance it holds. */
export function metricOf(draft: FigureDraft): ScenarioMetric {
	if (draft.figure === ACCOUNTS_FIGURE) return { accounts: [...draft.accounts] }
	if (draft.figure === "next12Months" || draft.figure === "trailing12Months") {
		return { expenses: draft.figure }
	}
	return draft.figure as Exclude<ScenarioMetric, object>
}
