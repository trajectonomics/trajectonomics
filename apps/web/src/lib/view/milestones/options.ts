/** The words the Milestone form offers: each list starts with a blank choice, so nothing is chosen for the person. */
import type { Choice } from "../plan-items/options"
import { ACCOUNTS_FIGURE, FIGURE_VALUES } from "./figures"

/** The blank first choice of every select: the form invents no kind, figure, comparison, terms, direction, person or milestone. */
export function blankChoice(label: string): Choice {
	return { value: "", label }
}

const BLANK = blankChoice

/** The five kinds of condition, in the words the form shows. */
export const CRITERION_KIND_CHOICES: readonly Choice[] = [
	BLANK("Choose what the condition waits for"),
	{ value: "date", label: "On a date" },
	{ value: "age", label: "At an age" },
	{ value: "after", label: "Some months after another milestone" },
	{ value: "amount", label: "When a figure reaches an amount" },
	{ value: "multiple", label: "When one figure reaches N times another" },
]

/** The figures a condition compares, in the ADR's words. */
const FIGURE_LABELS: Readonly<Record<string, string>> = {
	netWorth: "Net worth",
	accessibleNetWorth: "Accessible net worth",
	allAssets: "All assets",
	unlockedAssets: "Unlocked assets",
	liabilities: "Liabilities",
	[ACCOUNTS_FIGURE]: "The Accounts you choose",
	next12Months: "The next 12 months of spending",
	trailing12Months: "The last 12 months of spending",
}

/** The figure choices, each a named balance, the Accounts checklist or a spending window. */
export const FIGURE_CHOICES: readonly Choice[] = [
	BLANK("Choose a figure"),
	...FIGURE_VALUES.map((value) => ({ value, label: FIGURE_LABELS[value] ?? value })),
]

/** Whether a figure's comparison holds at or above, or at or below. */
export const COMPARISON_CHOICES: readonly Choice[] = [
	BLANK("Choose at least or at most"),
	{ value: "atLeast", label: "At least" },
	{ value: "atMost", label: "At most" },
]

/** The money a condition compares in: each year's money as stated, or deflated to today's. */
export const TERMS_CHOICES: readonly Choice[] = [
	BLANK("Choose the money"),
	{ value: "nominal", label: "In each year's money" },
	{ value: "real", label: "In today's money" },
]

/** Whether a `milestone` criterion counts months after the other one fired, or before. */
export const DIRECTION_CHOICES: readonly Choice[] = [
	BLANK("Choose after or before"),
	{ value: "after", label: "After it" },
	{ value: "before", label: "Before it" },
]

/** How a Milestone with several conditions fires: all of them, or any one. */
export const COMBINE_CHOICES: readonly Choice[] = [
	BLANK("Choose all or any"),
	{ value: "all", label: "All of these" },
	{ value: "any", label: "Any of these" },
]
