import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import type { Snapshot } from "../src/lib/contract"
import { checkParams, type PlanInput } from "../src/lib/snapshot"
import { redactDirectory } from "../src/lib/snapshot/redact"
import { demoCarryIn, demoJointCarryIn, demoSeparateCarryIn } from "./demo/carry-in"
import { DEMO_PATHS, DEMO_SEED, demoReturnModel } from "./demo/return-model"
import { demoExtraFailure } from "./demo-extra-files"
import { buildDemoLedger } from "./demo-ledger"
import { makeScratch, removeScratch } from "./scratch"
import { runSnapshot } from "./snapshot-run"
import { checkBinary } from "./traj-binary"

/** The demo's parameters: fixed dates, so the generated Demo snapshot is reproducible. */
export const DEMO_INPUT: PlanInput = {
	asOf: "2026-10-31",
	horizon: "2053-12-31",
	scenarios: [],
	compare: { a: "base", b: "retire-early" },
	// Born in June 1990, as `me` is in the Demo household (`scripts/demo/scenario.ts`).
	birthDate: "1990-06-15",
	ages: [45, 55, 60],
	monthly: false,
	carryIn: true,
	returnModel: null,
	paths: null,
	seed: null,
	// The Demo snapshot lists no future and reads no path, as web ADR 0020 decided. The file is gitignored
	// (web ADR 0021), so no formatter's size limit applies to it.
	futures: false,
	// The allowances page reads RMF, then ThaiESG, a thousand baht at a time: the inputs a person would choose.
	allowances: {
		labels: ["allowance.retirement.rmf", "allowance.thai_esg"],
		step: "1000",
		budget: null,
		minSaving: null,
	},
}

/** The demo's bare-label Scenarios, in the order their Carry-in records name them. */
const DEMO_SCENARIOS = ["base", "retire-early"]

/** The stand-in for the scratch data directory in the Demo snapshot. */
export const HOME_STAND_IN = "~/.traj"

/** The scratch ledger an extra read can use before `runDemo` removes it. */
export type DemoExtraPlace = {
	binary: string
	env: Record<string, string>
	records: readonly unknown[]
	home: string
}

export type DemoRun<Extra = unknown> =
	| { ok: true; snapshot: Snapshot; text: string; extra?: Extra }
	| { ok: false; message: string }

/**
 * Builds the fictional ledger in a scratch directory, runs the Plan over it, and returns the Snapshot
 * with the scratch path replaced by `~/.traj`. A caller may read the ledger once more through `extra`;
 * the scratch directory is removed afterwards.
 */
export async function runDemo<Extra = unknown>(
	binary: string,
	extra?: (place: DemoExtraPlace) => Promise<Extra>,
	breakdownDir?: string,
	pnlDir?: string,
): Promise<DemoRun<Extra>> {
	const scratch = await makeScratch("traj-web-demo-")
	try {
		const home = join(scratch, "traj-home")
		const ids = await buildDemoLedger({ binary, home, scratch })
		// The model sits in the data directory, so the Snapshot names it as `~/.traj/return-model.json`.
		const model = join(home, "return-model.json")
		await writeFile(model, `${JSON.stringify(demoReturnModel(ids), null, "\t")}\n`)
		const check = await checkBinary(binary, { ...process.env, DO_NOT_TRACK: "1" })
		if (!check.ok) return { ok: false, message: check.message }
		const params = checkParams({
			...DEMO_INPUT,
			returnModel: model,
			paths: DEMO_PATHS,
			seed: DEMO_SEED,
		})
		if (!params.ok) return { ok: false, message: params.error.message }
		const env = { ...process.env, TRAJ_HOME: home, DO_NOT_TRACK: "1" }
		const records = [
			...demoCarryIn(DEMO_SCENARIOS),
			...demoSeparateCarryIn(),
			...demoJointCarryIn(),
		]
		const place = { binary, env, records, home }
		const more = extra === undefined ? undefined : await extra(place)
		const run = await runSnapshot({ binary, env }, check.version, params.params, records)
		if (!run.ok) return { ok: false, message: run.error.message }
		if (breakdownDir !== undefined || pnlDir !== undefined) {
			const failure = await demoExtraFailure(
				place,
				run.snapshot,
				params.params,
				breakdownDir,
				pnlDir,
			)
			if (failure !== null) return { ok: false, message: failure }
		}
		const json = JSON.stringify(run.snapshot)
		return {
			ok: true,
			snapshot: run.snapshot,
			text: `${redactDirectory(json, home, HOME_STAND_IN)}\n`,
			...(more === undefined ? {} : { extra: more }),
		}
	} finally {
		await removeScratch(scratch)
	}
}
