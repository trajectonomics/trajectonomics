import { describe, expect, test } from "bun:test"
import { isAppError } from "../../errors"
import { must } from "../../store/testing"
import { readSpace } from "../store/tables"
import { readRecords } from "../store/tables-records"
import { pullCycle } from "./cycle"
import { loadEngine } from "./load"
import { emptyRelay } from "./relay-stubs-testing"
import { saveEngine } from "./save"
import { type CycleSummary, depsOf, type Session } from "./session"
import { sessionOn, setUpLocal } from "./session-testing"
import { syncRowsOf } from "./sync-rows-testing"

/** What a cycle did, without its attempt count: an interrupted run must match an uninterrupted one. */
function outcomeOf(cycle: CycleSummary): Omit<CycleSummary, "attempts"> {
	return {
		pulled: cycle.pulled,
		verdicts: cycle.verdicts,
		written: cycle.written,
		review: cycle.review,
		comparison: cycle.comparison,
		deletedSpaces: cycle.deletedSpaces,
	}
}

/** The record flags a device holds, by type: what is unpushed and kept for review. */
function recordFlagsOf(session: Session): unknown {
	return readRecords(session.db, session.keys.spaceId).map(({ type, dirty, review }) => ({
		type,
		dirty,
		review,
	}))
}

describe("two runs over one ledger", () => {
	test("a save from a run that loaded an older rev gives sync_busy, and leaves the newer state", async () => {
		const first = must(await setUpLocal(emptyRelay()))
		const loaded = must(await loadEngine(first.db, first.keys, depsOf(first)))
		const second = sessionOn(first.home, first.keys, emptyRelay(), first.now)
		must(await pullCycle(second))
		const kept = syncRowsOf(first.db)
		const failed = await saveEngine(first.db, loaded.state, loaded, {})
		expect(isAppError(failed) ? failed.body.code : undefined).toBe("sync_busy")
		expect(syncRowsOf(first.db)).toEqual(kept)
	})

	test("a write whose rev another run moved on is tried again, and ends as an uninterrupted run does", async () => {
		// The first pull settles the device's own records, so the other run's pull changes only the sync state's rev.
		const hooked = must(await setUpLocal(emptyRelay()))
		must(await pullCycle(hooked))
		const other = sessionOn(hooked.home, hooked.keys, emptyRelay(), hooked.now)
		let interleaved = false
		const once: Session = {
			...hooked,
			hooks: {
				beforeCommit: async () => {
					if (interleaved) return
					interleaved = true
					must(await pullCycle(other))
				},
			},
		}
		const retried = must(await pullCycle(once))
		expect(retried.attempts).toBe(2)

		const control = must(await setUpLocal(emptyRelay()))
		must(await pullCycle(control))
		must(await pullCycle(sessionOn(control.home, control.keys, emptyRelay(), control.now)))
		const direct = must(await pullCycle(control))
		expect(direct.attempts).toBe(1)
		expect(outcomeOf(retried)).toEqual(outcomeOf(direct))
		expect(readSpace(hooked.db, hooked.keys.spaceId)?.meta.rev).toBe(
			readSpace(control.db, control.keys.spaceId)?.meta.rev,
		)
		expect(recordFlagsOf(hooked)).toEqual(recordFlagsOf(control))
	})
})
