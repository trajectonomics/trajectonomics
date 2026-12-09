import { describe, expect, test } from "bun:test"
import { fromHex, signDeletionNotice } from "@trajectonomics/sync-core"
import { must } from "../../store/testing"
import { readSpace } from "../store/tables"
import { pullCycle } from "./cycle"
import { reportUntoldDeleted } from "./deleted-told"
import { loadEngine } from "./load"
import { pushLeaf } from "./push"
import { emptyRelay, stubRelay } from "./relay-stubs-testing"
import { depsOf, type Session } from "./session"
import { GENERATION, otherWriterAddsAccount, sessionOn, setUpLocal } from "./session-testing"

/** A deletion notice for the session's own space, signed with the owner's key. */
async function noticeFor(session: Session) {
	const loaded = must(await loadEngine(session.db, session.keys, depsOf(session)))
	return signDeletionNotice({
		spaceId: fromHex(loaded.state.spaceId),
		logHead: fromHex(loaded.state.logState.head),
		ed25519Seed: fromHex(session.keys.ed25519Seed),
	})
}

/** A reporting pull run, as `sync pull` ends one: the cycle, then the untold-deleted report that marks them told. */
async function pullReports(session: Session): Promise<string[]> {
	must(await pullCycle(session))
	return must(await reportUntoldDeleted(session))
}

/** A fresh session on the same home, as a later process would open: no in-memory record carries over. */
function freshSession(base: Session): Session {
	return sessionOn(base.home, base.keys, stubRelay({}), base.now)
}

describe("a deletion committed by a run that does not report it", () => {
	test("a push's inner pull commits it untold; the next reporting pull tells it once, in a new session", async () => {
		const base = must(await setUpLocal(emptyRelay()))
		const notice = await noticeFor(base)
		const relay = emptyRelay({
			readLog: async () => ({
				ok: true,
				status: 200,
				body: { entries: [], envelopes: [], more: false, notice },
				generation: GENERATION,
			}),
		})
		must(await pushLeaf({ ...base, relay }))
		// `pushLeaf` is not a reporting run: the stored deletion is still untold when it returns.
		expect(readSpace(base.db, base.keys.spaceId)?.meta.deleted).toBe(true)
		expect(readSpace(base.db, base.keys.spaceId)?.meta.deletedTold).toBe(false)
		expect(await pullReports(freshSession(base))).toEqual([base.keys.spaceId])
		expect(await pullReports(freshSession(base))).toEqual([])
	})

	test("an inner pull learns it on a stale answer; the next reporting pull tells it once", async () => {
		const base = must(await setUpLocal(emptyRelay()))
		const notice = await noticeFor(base)
		otherWriterAddsAccount(base.home, "Savings")
		let reads = 0
		const relay = emptyRelay({
			readLog: async () => {
				reads += 1
				return {
					ok: true,
					status: 200,
					body: {
						entries: [],
						envelopes: [],
						more: false,
						...(reads === 1 ? {} : { notice }),
					},
					generation: GENERATION,
				} as const
			},
			push: async () => ({
				ok: false,
				code: "sync_relay_refused",
				status: 409,
				error: "stale",
				detail: { stale: [] },
			}),
		})
		must(await pushLeaf({ ...base, relay }))
		// The stale answer's inner pull committed the deletion and `answer` dropped its cycle, but the stored
		// meta carries it: still untold here, told once by the next reporting pull in a fresh session.
		expect(readSpace(base.db, base.keys.spaceId)?.meta.deletedTold).toBe(false)
		expect(await pullReports(freshSession(base))).toEqual([base.keys.spaceId])
		expect(await pullReports(freshSession(base))).toEqual([])
		expect(reads).toBe(2)
	})
})
