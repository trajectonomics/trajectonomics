import type { ErrorBody, Snapshot } from "../src/lib/contract"
import {
	assembleSnapshot,
	missingLedgerSnapshot,
	type PlanParams,
	planStageTwo,
	type StageOneReads,
} from "../src/lib/snapshot"
import { withHorizon } from "./run-horizon"
import { runStageOne } from "./run-stage-one"
import { runStageTwo } from "./run-stages"
import type { RunContext } from "./run-traj"

/** The outcome of a run: the Snapshot, or the first error that stops it (a failed stage one). */
export type SnapshotRun = { ok: true; snapshot: Snapshot } | { ok: false; error: ErrorBody }

/** The first failed read of stage one, whose error stops the run; null when all three hold. */
export function firstStageOneFailure(one: StageOneReads): ErrorBody | null {
	for (const read of [one.scenarios, one.accounts, one.netWorth]) {
		if (!read.ok) return read.error
	}
	return null
}

/** The first failed stage-one read whose code is not the CLI's `ledger_missing`, if one exists. */
function foreignFailure(one: StageOneReads): ErrorBody | null {
	for (const read of [one.scenarios, one.accounts, one.netWorth]) {
		if (!read.ok && read.error.code !== "ledger_missing") return read.error
	}
	return null
}

/** The accounts envelope when it failed with `ledger_missing` and no other read failed with another code. */
function missingLedgerOf(one: StageOneReads): ErrorBody | null {
	if (one.accounts.ok || one.accounts.error.code !== "ledger_missing") return null
	return foreignFailure(one) === null ? one.accounts.error : null
}

/** The answer a stage one implies when the server serves without a ledger, or null when it fully succeeded. */
function noLedgerRun(
	one: StageOneReads,
	params: PlanParams,
	cliVersion: string,
): SnapshotRun | null {
	const failure = firstStageOneFailure(one)
	if (failure === null) return null
	const foreign = foreignFailure(one)
	if (foreign !== null) return { ok: false, error: foreign }
	const missing = missingLedgerOf(one)
	return missing === null
		? { ok: false, error: failure }
		: { ok: true, snapshot: missingLedgerSnapshot({ params, cliVersion, error: missing }) }
}

/**
 * Runs the Plan against a `traj` binary and assembles the Snapshot. Stage one is the only stage whose
 * failure stops the run; a failed later read falls back where it can and stays in the Snapshot as its
 * error envelope.
 */
export async function runSnapshot(
	context: RunContext,
	cliVersion: string,
	params: PlanParams,
	records: readonly unknown[] = [],
	serveWithoutLedger = false,
): Promise<SnapshotRun> {
	const first = await runStageOne(context, params)
	const failure = firstStageOneFailure(first)
	if (failure === null) return runFromStageOne(context, cliVersion, params, first, records)
	if (!serveWithoutLedger) return { ok: false, error: failure }
	const foreign = foreignFailure(first)
	if (foreign !== null) return { ok: false, error: foreign }
	// `init` may have landed between the parallel reads: read stage one once more.
	const one = [first.scenarios, first.accounts, first.netWorth].some((read) => read.ok)
		? await runStageOne(context, params)
		: first
	return (
		noLedgerRun(one, params, cliVersion) ??
		runFromStageOne(context, cliVersion, params, one, records)
	)
}

/** Stage two and the assembly, from a stage one that already ran and held. */
export async function runFromStageOne(
	context: RunContext,
	cliVersion: string,
	params: PlanParams,
	one: StageOneReads,
	records: readonly unknown[],
): Promise<SnapshotRun> {
	const { params: effective, document } = await withHorizon(context, params, one)
	const plan = planStageTwo(effective, one)
	const two = await runStageTwo(context, plan, records, document)
	const snapshot = assembleSnapshot({
		params: effective,
		scenarios: plan.scenarios,
		historyDates: plan.historyDates,
		cliVersion,
		reads: { ...two, accounts: one.accounts, netWorth: one.netWorth, scenarios: one.scenarios },
	})
	return { ok: true, snapshot }
}
