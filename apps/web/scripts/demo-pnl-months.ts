// Writes one file per viewing month of the Demo, from the same scratch ledger the Snapshot reads (ADR 0033).
// Each file is the body the loopback `POST /reread` answers, redacted the same way as the Snapshot. The hosted
// build copies these files; the loopback build does not ship them.
import { mkdir, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { pnl, type Read, type Snapshot } from "../src/lib/contract"
import type { PlanParams } from "../src/lib/snapshot"
import { plainRead } from "../src/lib/snapshot/planned"
import { pnlMonthFiles, pnlMonthRead } from "../src/lib/snapshot/pnl-month"
import { redactDirectory } from "../src/lib/snapshot/redact"
import { type DemoExtraPlace, HOME_STAND_IN } from "./demo-run"
import { runPlanned } from "./run-planned"
import { mapPool } from "./run-pool"

type Item = { month: string; file: string }
type Answer = { item: Item; read: Read<unknown> }

/** Runs one month's P&L against the scratch ledger, with the Snapshot's As-of. */
function readOne(place: DemoExtraPlace, params: PlanParams, item: Item): Promise<Answer> {
	const planned = plainRead(pnlMonthRead(params.asOf, item.month))
	return runPlanned({ binary: place.binary, env: place.env }, planned, pnl, place.records).then(
		(read) => ({ item, read }),
	)
}

/** The label a failure names, so a broken month is found without opening every file. */
function label(item: Item): string {
	return `P&L month ${item.month} (${item.file})`
}

/**
 * Writes the Demo's P&L files into `dir`, four reads at a time. A failed read throws with the month named;
 * the demo task then fails rather than shipping a file the browser cannot trust.
 */
export async function writeDemoPnlMonths(
	place: DemoExtraPlace,
	snapshot: Snapshot,
	params: PlanParams,
	dir: string,
): Promise<void> {
	const answers = await mapPool(pnlMonthFiles(snapshot), (item) => readOne(place, params, item))
	for (const { item, read } of answers) {
		if (!read.ok) throw new Error(`The Demo ${label(item)} failed: ${read.error.message}`)
		const body = JSON.stringify({ ok: true, pnl: read })
		const path = join(dir, item.file)
		await mkdir(dirname(path), { recursive: true })
		await writeFile(path, redactDirectory(body, place.home, HOME_STAND_IN))
	}
}

/** Writes the files, returning a failure message instead of throwing, for the demo task's exit code. */
export async function demoPnlMonthsFailure(
	place: DemoExtraPlace,
	snapshot: Snapshot,
	params: PlanParams,
	dir: string,
): Promise<string | null> {
	try {
		await writeDemoPnlMonths(place, snapshot, params, dir)
		return null
	} catch (error) {
		return error instanceof Error ? error.message : String(error)
	}
}
