// The documents of stage two: one `scenario show` per Scenario. The main plan's read, which a whole
// read already made for the horizon, is kept rather than made a second time (cli ADR-0090).
import type { Read, ScenarioShow, SnapshotReads } from "../src/lib/contract"
import { scenarioShow } from "../src/lib/contract"
import type { StageTwoPlan } from "../src/lib/snapshot"
import type { MainDocument } from "./run-horizon"
import { runPlanned } from "./run-planned"
import { type Pool, recordWithPool } from "./run-pool"
import type { RunContext } from "./run-traj"

/** The planned documents without the main plan's, which a whole read already read. */
function withoutKept(
	documents: StageTwoPlan["documents"],
	kept: MainDocument | null,
): StageTwoPlan["documents"] {
	if (kept === null) return documents
	return Object.fromEntries(Object.entries(documents).filter(([name]) => name !== kept.name))
}

/** The read documents in the plan's order, with the main plan's kept read back in its place. */
function withKept(
	planned: StageTwoPlan["documents"],
	read: Record<string, Read<ScenarioShow>>,
	kept: MainDocument | null,
): SnapshotReads["documents"] {
	if (kept === null) return read
	const documents: SnapshotReads["documents"] = {}
	for (const name of Object.keys(planned)) {
		const found = name === kept.name ? kept.read : read[name]
		if (found !== undefined) documents[name] = found
	}
	return documents
}

/** Reads the stage-two documents, keeping the main plan's read a whole read already made. */
export async function runDocuments(
	context: RunContext,
	plan: StageTwoPlan,
	records: readonly unknown[],
	kept: MainDocument | null,
	pool: Pool,
): Promise<SnapshotReads["documents"]> {
	const planned = withoutKept(plan.documents, kept)
	const read = await recordWithPool(pool, planned, (p) =>
		runPlanned(context, p, scenarioShow, records),
	)
	return withKept(plan.documents, read, kept)
}
