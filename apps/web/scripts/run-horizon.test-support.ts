// The household horizon tests' shared ledger and editor (cli ADR-0090): a fresh demo ledger, the requested
// `--horizon` with `--horizon-from household`, and one Edit run through the loopback guards.
import { join } from "node:path"
import type { Snapshot } from "../src/lib/contract"
import { demoCarryIn } from "./demo/carry-in"
import { copyDemoLedger } from "./demo-ledger.test-support"
import { BINARY } from "./edit-fixture.test-support"
import { editRequest, PARAMS, PORT, TOKEN } from "./edit-request.test-support"
import type { RunContext } from "./run-traj"
import { makeScratch } from "./scratch"
import { createEditor, type Editor } from "./serve-edit"

export const HORIZON = "2056-12-01"

export const PARAMS_HERE = {
	...PARAMS,
	horizon: HORIZON,
	horizonFrom: "household" as const,
	scenarios: ["base"],
	carryIn: true,
}

/** A fresh copy of the demo ledger in a scratch directory `scrubs` removes, and the `traj` that reads it. */
export async function horizonLedger(
	prefix: string,
	scrubs: string[],
): Promise<{ home: string; traj: RunContext }> {
	const scratch = await makeScratch(prefix)
	scrubs.push(scratch)
	const home = join(scratch, "traj-home")
	await copyDemoLedger({ binary: BINARY, home, scratch })
	return {
		home,
		traj: { binary: BINARY, env: { ...process.env, TRAJ_HOME: home, DO_NOT_TRACK: "1" } },
	}
}

/** An editor whose requests go through the loopback guards with the test token. */
export function horizonEditor(traj: RunContext): Editor {
	return createEditor({
		traj,
		cliVersion: "test",
		params: PARAMS_HERE,
		records: demoCarryIn(["base"]),
		token: TOKEN,
	})
}

/** Runs one Edit and answers its Snapshot, or throws the refusal. */
export async function horizonEdit(editor: Editor, body: unknown): Promise<Snapshot> {
	const response = await editor.edit(editRequest({}, JSON.stringify(body)), PORT)
	const answer = (await response.json()) as {
		ok: boolean
		snapshot?: Snapshot
		error?: { code: string; message: string }
	}
	if (!answer.ok || answer.snapshot === undefined) {
		throw new Error(`the Edit failed: ${answer.error?.code ?? "no snapshot"}`)
	}
	return answer.snapshot
}
