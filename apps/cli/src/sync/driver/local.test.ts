import { Database } from "bun:sqlite"
import { describe, expect, test } from "bun:test"
import { readdirSync } from "node:fs"
import { join } from "node:path"
import { isAppError } from "../../errors"
import { fileMode, must } from "../../store/testing"
import { approveHeld } from "./approve"
import { ensureDailyCopy } from "./copy"
import { pullCycle } from "./cycle"
import { pushLeaf } from "./push"
import { emptyRelay } from "./relay-stubs-testing"
import { ambientOf } from "./relay-testing"
import { sessionOf } from "./session"
import {
	freshHome,
	makeKeys,
	NO_RELAY,
	otherWriterAddsAccount,
	setUpLocal,
} from "./session-testing"
import { syncStatus } from "./status"

/** The code of a driver's error, or undefined when the call did not fail. */
function codeOf(outcome: unknown): string | undefined {
	return isAppError(outcome) ? outcome.body.code : undefined
}

/** The instant at noon UTC on a date, so the copy's day is that date. */
function noonOf(date: string): number {
	return Date.parse(`${date}T12:00:00.000Z`)
}

describe("a ledger that was never set up", () => {
	test("pull, push and approve refuse with sync_not_set_up", async () => {
		const home = freshHome()
		const session = sessionOf(ambientOf(home, emptyRelay()), await makeKeys("local"))
		expect(codeOf(await pullCycle(session))).toBe("sync_not_set_up")
		expect(codeOf(await pushLeaf(session))).toBe("sync_not_set_up")
		expect(codeOf(await approveHeld(session))).toBe("sync_not_set_up")
	})

	test("status names the keys file and the sync state as missing, and a set-up home without a relay call", async () => {
		const home = freshHome()
		const unset = syncStatus(home, new Database(join(home, "traj.db")))
		expect(unset).toEqual({ setUp: false, missing: ["keys file", "sync state"] })
		const set = must(await setUpLocal(emptyRelay()))
		const status = syncStatus(set.home, set.db)
		if (isAppError(status) || !status.setUp) throw new Error("expected a set-up status")
		expect(status.relay).toBe(NO_RELAY)
		expect(status.highestSeq).toBe(0)
		expect(status.held.count).toBe(0)
		expect(status.keyStore).toBe("file")
	})
})

describe("the daily copy", () => {
	test("is made at mode 0600 in a 0700 folder, and a copy more than seven days old is removed", () => {
		const home = freshHome()
		otherWriterAddsAccount(home, "Savings")
		const db = new Database(join(home, "traj.db"))
		expect(ensureDailyCopy(home, db, noonOf("2025-12-25"))).toBeUndefined()
		expect(ensureDailyCopy(home, db, noonOf("2025-12-26"))).toBeUndefined()
		expect(ensureDailyCopy(home, db, noonOf("2026-01-02"))).toBeUndefined()
		const folder = join(home, "sync", "copies")
		// Eight days before the newest copy goes; seven days before it stays.
		expect(readdirSync(folder).sort()).toEqual(["2025-12-26.db", "2026-01-02.db"])
		expect(fileMode(folder)).toBe(0o700)
		const copyPath = join(folder, "2026-01-02.db")
		expect(fileMode(copyPath)).toBe(0o600)
		const copy = new Database(copyPath, { readonly: true })
		expect(copy.query("SELECT count(*) AS n FROM account").get()).toEqual({ n: 1 })
		copy.close()
		db.close()
	})
})
