#!/usr/bin/env bun
// Writes public/demo/snapshot.json, the Demo snapshot, demo-breakdown/, its Reporting-year files, and
// public/demo/pnl/, its viewing-month P&L files, from the fictional ledger. All are generated and git-ignored,
// so they are compact JSON with no formatter step (ADR 0021, 0033, 0036). Two runs write the same bytes
// (cli ADR 0074), which `demo-regeneration.test.ts` checks.
import { mkdir, rm, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import { generateDemo } from "./demo-generate"
import { DEMO_BREAKDOWN_DIR, DEMO_PNL_DIR, DEMO_SNAPSHOT_FILE } from "./demo-snapshot"

/** Builds the snapshot and the breakdown files, and returns the exit code. */
async function main(): Promise<number> {
	// No stale file from a previous generation may survive into this one.
	await rm(DEMO_BREAKDOWN_DIR, { recursive: true, force: true })
	await rm(DEMO_PNL_DIR, { recursive: true, force: true })
	const run = await generateDemo(DEMO_BREAKDOWN_DIR, DEMO_PNL_DIR)
	if (!run.ok) {
		process.stderr.write(`The demo could not be built: ${run.message}\n`)
		return 1
	}
	await mkdir(dirname(DEMO_SNAPSHOT_FILE), { recursive: true })
	await writeFile(DEMO_SNAPSHOT_FILE, run.text)
	process.stdout.write(`Wrote ${DEMO_SNAPSHOT_FILE} (${Buffer.byteLength(run.text)} bytes).\n`)
	return 0
}

process.exitCode = await main()
