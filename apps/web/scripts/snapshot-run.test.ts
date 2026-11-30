import { describe, expect, test } from "bun:test"
import { ledgerState } from "../src/lib/snapshot"
import { PARAMS } from "./edit-request.test-support"
import { runSnapshot } from "./snapshot-run"

function refusal(code: string, exitCode: number) {
	const script = `echo '{"error":{"code":"${code}","exitCode":${exitCode},"message":"Refused."}}' >&2; exit ${exitCode}`
	return { binary: "/bin/sh", prefix: ["-c", script, "traj"] }
}

describe("stage-one failures when the server serves without a ledger", () => {
	test("default_home_refused still stops the run", async () => {
		const run = await runSnapshot(refusal("default_home_refused", 3), "test", PARAMS, [], true)
		expect(run.ok).toBe(false)
		if (!run.ok) expect(run.error.code).toBe("default_home_refused")
	})

	test("permission_denied still stops the run", async () => {
		const run = await runSnapshot(refusal("permission_denied", 1), "test", PARAMS, [], true)
		expect(run.ok).toBe(false)
		if (!run.ok) expect(run.error.code).toBe("permission_denied")
	})

	test("ledger_missing serves a no-ledger Snapshot whose accounts read holds the envelope", async () => {
		const run = await runSnapshot(refusal("ledger_missing", 4), "test", PARAMS, [], true)
		expect(run.ok).toBe(true)
		if (run.ok) {
			expect(ledgerState(run.snapshot)).toBe("missing")
			const accounts = run.snapshot.reads.accounts
			expect(accounts.ok ? "" : accounts.error.code).toBe("ledger_missing")
			expect(run.snapshot.reads.scenarios.ok).toBe(false)
		}
	})

	test("the offline Snapshot still stops on ledger_missing", async () => {
		const run = await runSnapshot(refusal("ledger_missing", 4), "test", PARAMS)
		expect(run.ok).toBe(false)
		if (!run.ok) expect(run.error.code).toBe("ledger_missing")
	})
})
