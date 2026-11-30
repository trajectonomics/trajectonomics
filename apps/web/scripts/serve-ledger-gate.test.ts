import { describe, expect, test } from "bun:test"
import { missingLedgerSnapshot } from "../src/lib/snapshot"
import { PARAMS } from "./edit-request.test-support"
import { ledgerDenial } from "./serve-ledger-gate"
import type { SnapshotRun } from "./snapshot-run"

const MISSING = { code: "ledger_missing", exitCode: 4, message: "No ledger." }
const held = missingLedgerSnapshot({ params: PARAMS, cliVersion: "test", error: MISSING })

async function answer(run: SnapshotRun) {
	const response = await ledgerDenial({ held, route: "reread", refresh: async () => run })
	return response === null ? null : { status: response.status, body: await response.json() }
}

describe("the ledger gate when the held Snapshot has no ledger", () => {
	test("a refresh that fails answers its own error as data, not no_ledger", async () => {
		const corrupt = { code: "database_corrupt", exitCode: 3, message: "Unreadable." }
		expect(await answer({ ok: false, error: corrupt })).toEqual({
			status: 200,
			body: { ok: false, error: corrupt },
		})
	})

	test("a refresh that still finds no ledger refuses with no_ledger", async () => {
		expect((await answer({ ok: true, snapshot: held }))?.body.error.code).toBe("no_ledger")
	})
})
