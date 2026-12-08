import type { Database } from "bun:sqlite"
import { describe, expect, test } from "bun:test"
import { isAppError } from "../../errors"
import { must } from "../../store/testing"
import { readRecords, readState } from "../store/tables"
import { MAX_ATTEMPTS, pullCycle } from "./cycle"
import { emptyRelay } from "./relay-stubs-testing"
import type { CycleSummary, Session } from "./session"
import { otherWriterAddsAccount, setUpLocal } from "./session-testing"
import { syncStatus } from "./status"

/** The code of a driver's error, or undefined when the call did not fail. */
function codeOf(outcome: unknown): string | undefined {
	return isAppError(outcome) ? outcome.body.code : undefined
}

/** A cycle's outcome without its attempt count: what a run did, which an uninterrupted run would match. */
function outcomeOf(cycle: CycleSummary): Omit<CycleSummary, "attempts"> {
	return {
		pulled: cycle.pulled,
		verdicts: cycle.verdicts,
		written: cycle.written,
		review: cycle.review,
		comparison: cycle.comparison,
	}
}

/** The pending shape of a home: what is unpushed, held, waiting and kept for review, by type and count. */
function pendingShapeOf(home: string, db: Database): unknown {
	const status = syncStatus(home, db)
	if (isAppError(status) || !status.setUp) throw new Error("the home is not set up")
	return {
		unpushed: status.unpushed.records.map(({ type }) => type),
		held: status.held.count,
		quarantined: status.quarantined.count,
		waiting: status.waiting.count,
		review: status.review,
		comparison: status.comparison,
	}
}

describe("a write that finds the ledger changed", () => {
	test("is tried again, and the retry leaves what an uninterrupted run would", async () => {
		const hooked = must(await setUpLocal(emptyRelay()))
		let writes = 0
		const once: Session = {
			...hooked,
			hooks: {
				beforeCommit: () => {
					if (writes === 0) otherWriterAddsAccount(hooked.home, "Savings")
					writes += 1
				},
			},
		}
		const retried = must(await pullCycle(once))
		expect(retried.attempts).toBe(2)

		const control = must(await setUpLocal(emptyRelay()))
		otherWriterAddsAccount(control.home, "Savings")
		const direct = must(await pullCycle(control))
		expect(direct.attempts).toBe(1)
		expect(outcomeOf(retried)).toEqual(outcomeOf(direct))
		expect(pendingShapeOf(hooked.home, hooked.db)).toEqual(pendingShapeOf(control.home, control.db))
	})

	test(`gives sync_busy after ${MAX_ATTEMPTS} tries, and persists nothing`, async () => {
		const session = must(await setUpLocal(emptyRelay()))
		const stateBefore = readState(session.db)
		const recordsBefore = readRecords(session.db)
		let writes = 0
		const always: Session = {
			...session,
			hooks: {
				beforeCommit: () => {
					writes += 1
					otherWriterAddsAccount(session.home, `Account ${writes}`)
				},
			},
		}
		const failed = await pullCycle(always)
		expect(codeOf(failed)).toBe("sync_busy")
		expect(writes).toBe(MAX_ATTEMPTS)
		expect(readState(session.db)).toEqual(stateBefore)
		expect(readRecords(session.db)).toEqual(recordsBefore)
	})
})
