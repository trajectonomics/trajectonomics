// Writes one file per Reporting year of every Demo plan, from the same scratch ledger the Snapshot
// reads (ADR 0036, §4). Each file is the body the loopback `POST /reread` answers, redacted the same
// way as the Snapshot. Nothing reads these files yet; the hosted build copies them (hosted-breakdown).
import { mkdir, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { type ProjectionRun, projectionRun, type Read, type Snapshot } from "../src/lib/contract"
import type { PlanParams } from "../src/lib/snapshot"
import { breakdownFiles, breakdownRead, sameProjection } from "../src/lib/snapshot/breakdown"
import { redactDirectory } from "../src/lib/snapshot/redact"
import { type DemoExtraPlace, HOME_STAND_IN } from "./demo-run"
import { runPlanned } from "./run-planned"
import { mapPool } from "./run-pool"

type Item = { plan: string; year: number; file: string }
type Answer = { item: Item; read: Read<ProjectionRun> }

/** Runs one Reporting year's months against the scratch ledger, with the Snapshot's dates and Carry-in. */
function readOne(place: DemoExtraPlace, params: PlanParams, item: Item): Promise<Answer> {
	const planned = breakdownRead(params, item.plan, 1, item.year)
	return runPlanned(
		{ binary: place.binary, env: place.env },
		planned,
		projectionRun,
		place.records,
	).then((read) => ({ item, read }))
}

/** The label a failure names, so a broken year is found without opening 112 files. */
function label(item: Item): string {
	return `plan ${item.plan}, Reporting year ${item.year} (${item.file})`
}

/**
 * Writes the Demo's breakdown files into `dir`, four reads at a time. A failed read, or one of another
 * plan's content, throws with the plan and year named; the demo task then fails rather than shipping a
 * file the browser cannot trust.
 */
export async function writeDemoBreakdown(
	place: DemoExtraPlace,
	snapshot: Snapshot,
	params: PlanParams,
	dir: string,
): Promise<void> {
	const answers = await mapPool(breakdownFiles(snapshot), (item) => readOne(place, params, item))
	for (const { item, read } of answers) {
		if (!read.ok)
			throw new Error(`The Demo breakdown of ${label(item)} failed: ${read.error.message}`)
		const held = snapshot.reads.projections[item.plan]
		if (held?.ok !== true)
			throw new Error(`The Demo Snapshot holds no projection for ${label(item)}.`)
		if (!sameProjection(held.data, read.data))
			throw new Error(`The Demo breakdown of ${label(item)} is of another plan.`)
		const body = JSON.stringify({ ok: true, breakdown: read })
		const path = join(dir, item.file)
		await mkdir(dirname(path), { recursive: true })
		await writeFile(path, redactDirectory(body, place.home, HOME_STAND_IN))
	}
}

/** Writes the files, returning a failure message instead of throwing, for the demo task's exit code. */
export async function demoBreakdownFailure(
	place: DemoExtraPlace,
	snapshot: Snapshot,
	params: PlanParams,
	dir: string,
): Promise<string | null> {
	try {
		await writeDemoBreakdown(place, snapshot, params, dir)
		return null
	} catch (error) {
		return error instanceof Error ? error.message : String(error)
	}
}
