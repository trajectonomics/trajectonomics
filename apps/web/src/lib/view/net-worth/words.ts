import { formatDate, formatMonth } from "../../format"

/**
 * The sentence above a future month's Accounts (web ADR 0038): the date the `balances` table states and the month
 * the person chose, both as the page already prints them.
 */
export function planBalancesSentence(date: string, month: string, plan: string): string {
	return `Your accounts at ${formatDate(date)}, the end of the plan year that holds ${formatMonth(month)}, in the plan ${plan}.`
}
