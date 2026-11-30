import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { ledgerState } from "../src/lib/snapshot"
import { BINARY, SLOW_MS } from "./edit-fixture.test-support"
import { PARAMS } from "./edit-request.test-support"
import { makeScratch, removeScratch } from "./scratch"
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

	test("a failure with another code among ledger_missing ones still stops the run", async () => {
		const script = `code=ledger_missing; exitCode=4; case "$*" in *networth*) code=permission_denied; exitCode=1;; esac; printf '{"error":{"code":"%s","exitCode":%s,"message":"Refused."}}' "$code" "$exitCode" >&2; exit $exitCode`
		const run = await runSnapshot(
			{ binary: "/bin/sh", prefix: ["-c", script, "traj"] },
			"test",
			PARAMS,
			[],
			true,
		)
		expect(run.ok).toBe(false)
		if (!run.ok) expect(run.error.code).toBe("permission_denied")
	})

	test.each([
		["account", "list"],
		["scenario", "list"],
		["report", "networth"],
	])(
		"the race where init landed between the parallel reads, missed by %s %s, runs stage one once more",
		async (first, second) => {
			const scratch = await makeScratch("traj-web-race-")
			try {
				const home = join(scratch, "traj-home")
				const env = { ...process.env, TRAJ_HOME: home, DO_NOT_TRACK: "1" }
				const init = Bun.spawnSync([BINARY, "init", "--json"], { env })
				expect(init.exitCode).toBe(0)
				const script = `if [ "$1" = "$MISS1" ] && [ "$2" = "$MISS2" ] && [ ! -e "$FLAG" ]; then touch "$FLAG"; printf '{"error":{"code":"ledger_missing","exitCode":4,"message":"Refused."}}' >&2; exit 4; fi; exec "$TRAJ" "$@"`
				const context = {
					binary: "/bin/sh",
					prefix: ["-c", script, "traj"],
					env: { ...env, TRAJ: BINARY, FLAG: join(scratch, "failed"), MISS1: first, MISS2: second },
				}
				const run = await runSnapshot(context, "test", PARAMS, [], true)
				expect(run.ok).toBe(true)
				if (run.ok) expect(ledgerState(run.snapshot)).toBe("present")
			} finally {
				await removeScratch(scratch)
			}
		},
		SLOW_MS,
	)
})
