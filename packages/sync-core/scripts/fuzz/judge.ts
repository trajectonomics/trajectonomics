import { canon } from "./canon"
import type { Verdict } from "./classify"
import { clip, describeThrown, type Run } from "./run"
import type { Answer, Inputs, Target } from "./target"

export type Failure = {
	readonly oracle: string
	readonly expected: string
	readonly got: string
}

const ARGON2_CALL_MS = 60_000

/** The oracles that hold for any answer: no untyped throw, no answer where the target never answers an error, no slow call. */
function callFailure(target: Target, run: Run, callMs: number): Failure | undefined {
	if (run.thrown !== undefined) {
		return { oracle: "typed", expected: "a SyncError code", got: describeThrown(run.thrown) }
	}
	const answer = run.answer ?? {}
	if (target.neverThrows === true && "error" in answer) {
		return { oracle: "never-throws", expected: "an answer", got: canon(answer) }
	}
	const limit = target.argon2 === true ? ARGON2_CALL_MS : callMs
	if (run.ms > limit) {
		return { oracle: "slow", expected: `at most ${limit} ms`, got: `${Math.round(run.ms)} ms` }
	}
	return undefined
}

/** The oracles that depend on the mutant's class, as classified against the original's answer. */
function classFailure(
	target: Target,
	verdict: Verdict,
	original: string,
	answer: Answer,
): Failure | undefined {
	const got = canon(answer)
	const refused = target.refused(answer)
	if (verdict === "equivalent" && got !== original) {
		return { oracle: "equal", expected: original, got: clip(got) }
	}
	if ((verdict === "fixed" || verdict === "bound") && !refused) {
		return { oracle: "refused", expected: "refused", got: clip(got) }
	}
	if (verdict === "other" && got !== original && !refused) {
		return { oracle: "equal-or-refused", expected: clip(original), got: clip(got) }
	}
	return undefined
}

/** The first oracle the call breaks, or `undefined` when the call passes all of them. */
export function judge(
	target: Target,
	verdict: Verdict,
	original: string,
	run: Run,
	input: Inputs,
	callMs: number,
): Failure | undefined {
	const early = callFailure(target, run, callMs)
	if (early !== undefined) return early
	const answer = run.answer ?? {}
	const late = classFailure(target, verdict, original, answer)
	if (late !== undefined) return late
	const message = target.invariant?.(input, answer)
	return message === undefined
		? undefined
		: { oracle: "invariant", expected: message, got: clip(canon(answer)) }
}
