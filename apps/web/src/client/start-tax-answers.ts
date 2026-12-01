/**
 * Step Tax's after-save test: the figure shows only while the plan stores a tax and this visit changed nothing. An
 * untaxed plan's echo is not a change, and nothing is written here.
 */
import type { Snapshot } from "../lib/contract"
import { startAnswersOf } from "./setup-retry.svelte.js"
import type { StartTaxSession } from "./start-tax.svelte.js"

/** Whether the picture may show the CLI's first full year instead of the echo. */
export function taxFigureShown(session: StartTaxSession, snapshot: Snapshot): boolean {
	return !session.changed(snapshot) && startAnswersOf(snapshot).tax !== null
}
