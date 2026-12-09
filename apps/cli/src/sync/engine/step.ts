import type { RecordState } from "@trajectonomics/sync-core"
import { compare } from "./compare"
import { edit } from "./edit"
import { generationStep } from "./generation"
import type { Input } from "./input"
import { codeOf, sameFields, sortRecords } from "./keys"
import type { Output } from "./output"
import { pullPage } from "./pull"
import { prepare } from "./push"
import { pushAccepted, pushStale } from "./push-result"
import { approve, recheck } from "./recheck"
import { adoptLog, deletion } from "./remote"
import type { EngineState, Working } from "./state"
import { bundleStep, envelopeStep } from "./trust"
import type { Deps } from "./types"
import { workingOf } from "./working"

/**
 * One step: a state and one thing that happened, giving the state after it and what the caller must
 * do. The input state is never changed: each step works on a fresh copy, and the state it returns
 * belongs to the caller, who passes it to the next step rather than changing it. A hostile input gets
 * a verdict, never a throw.
 */
export async function step(
	state: EngineState,
	input: Input,
	ctx: Deps,
): Promise<[EngineState, Output]> {
	const d = workingOf(state)
	try {
		const part = await run(d, ctx, input)
		return [d, { ...part, verdicts: part.verdicts ?? [], changed: changedRecords(state, d) }]
	} catch (error) {
		// A failure leaves the input as it was: the working copy is dropped, not kept.
		return [state, { verdicts: [{ verdict: "refused", problem: codeOf(error) }], changed: [] }]
	}
}

async function run(d: Working, ctx: Deps, input: Input): Promise<Partial<Output>> {
	if (d.deleted) return deletedRun(input)
	if ("client" in input) return clientRun(d, ctx, input)
	return relayRun(d, ctx, input)
}

/**
 * After the owner's notice, every relay input is warned `space-deleted` and changes nothing, a local
 * edit is refused, and every other client input gives no verdict and changes nothing.
 */
function deletedRun(input: Input): Partial<Output> {
	if (!("client" in input)) return { verdicts: [{ verdict: "warned", problem: "space-deleted" }] }
	if (input.client === "edit")
		return { verdicts: [{ verdict: "refused", problem: "space-deleted" }] }
	return { verdicts: [] }
}

function clientRun(
	d: Working,
	ctx: Deps,
	input: Extract<Input, { readonly client: string }>,
): Partial<Output> {
	switch (input.client) {
		case "edit":
			return { verdicts: [edit(d, ctx, input)] }
		case "prepare-push":
			return prepare(d, ctx)
		case "recheck":
			return { verdicts: recheck(d, ctx) }
		case "approve":
			return { verdicts: approve(d, ctx) }
		case "compare":
			return compare(d, ctx)
	}
}

async function relayRun(
	d: Working,
	ctx: Deps,
	input: Extract<Input, { readonly relay: string }>,
): Promise<Partial<Output>> {
	switch (input.relay) {
		case "pull":
			return { verdicts: pullPage(d, ctx, input.response) }
		case "log":
			return { verdicts: adoptLog(d, input.entries) }
		case "deletion":
			return { verdicts: [deletion(d, input.notice)] }
		case "envelope":
			return { verdicts: await envelopeStep(d, input.epoch, input.envelope) }
		case "bundle":
			return { verdicts: bundleStep(d, input.bundle) }
		case "unavailable":
		case "space-deleted":
			return { verdicts: [{ verdict: "warned", problem: input.relay }] }
		case "push-accepted":
			return { verdicts: pushAccepted(d, input.seqs) }
		case "push-stale":
			return { verdicts: pushStale(d) }
		case "generation":
			return { verdicts: generationStep(d, input.generation) }
	}
}

/** The records whose merged state differs from the input state, in type and id order. */
function changedRecords(before: EngineState, after: Working): RecordState[] {
	const changed: RecordState[] = []
	for (const [key, record] of after.records) {
		const previous = before.records.get(key)
		if (previous !== record && (previous === undefined || !sameFields(previous, record))) {
			changed.push(record)
		}
	}
	return sortRecords(changed)
}
