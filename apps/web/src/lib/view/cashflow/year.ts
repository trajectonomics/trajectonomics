/**
 * The Annual roll-up a viewing month shows, and the page's one sentence about where the month falls (web ADR 0033).
 * The roll-ups run from the As-of's anniversary, so the sentence names the span that holds the month.
 */
import type { ProjectionRun } from "../../contract"
import { periodFor } from "../viewing-date/rows"
import { rollupSentence, sideSentence } from "../viewing-date/words"
import { type Rollup, rollupsOf } from "./cashflow"

/** The roll-up a month shows, and the sentence for a month inside it or outside the plan's years. */
export interface CashflowYear {
	readonly rollup: Rollup | null
	/** The roll-up's own sentence, the side sentence for a month outside it, or null with no roll-up. */
	readonly sentence: string | null
}

/**
 * The roll-up that holds a viewing month, from the period's own dates and nothing added, with the sentence the page
 * says under its focus. A month the plan ran out inside is in its last roll-up, and the month after it says so.
 */
export function cashflowYearAt(run: ProjectionRun, month: string): CashflowYear {
	const rollups = rollupsOf(run)
	const runsOut = run.runsOut?.date ?? null
	const at = periodFor(rollups, month, runsOut)
	if (at === null) return { rollup: null, sentence: null }
	return {
		rollup: at.period,
		sentence:
			at.side === "in"
				? rollupSentence(month, at.period.from, at.period.to)
				: sideSentence("cashflow", at.side, month, at.period, runsOut ?? run.horizon),
	}
}
