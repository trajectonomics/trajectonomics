import { bodyIsValid } from "./log-body"
import { planDraft } from "./log-plan"
import type { Draft, LogState, Plan, ReplayProblem } from "./log-state"

/** A draft's verdict: the plan it would make, or the code a replay gives the entry it would sign. */
export type DraftOutcome =
	| { readonly ok: true; readonly plan: Plan }
	| { readonly ok: false; readonly problem: ReplayProblem }

/**
 * Checks a draft against the state it would extend, with no signature (ADR 0010, decision 5). It runs
 * the body check and the kind's rule that a replay runs for the entry the draft would become, so a
 * draft refused here is refused by the log with the same code. `key-change` is checked like every
 * other kind here: `authorEntry` is what refuses to write one.
 */
export function checkDraft(state: LogState, draft: Draft): DraftOutcome {
	if (!bodyIsValid(draft.kind, draft.body)) return { ok: false, problem: "bad-body" }
	const outcome = planDraft(state, draft)
	return typeof outcome === "string" ? { ok: false, problem: outcome } : { ok: true, plan: outcome }
}
