import { describe, expect, test } from "bun:test"
import { fromHex, signDeletionNotice } from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { must } from "../../store/testing"
import { statusOutput } from "../output/status"
import { cryptoRandom } from "../random"
import { readSpace } from "../store/tables"
import { pullCycle } from "./cycle"
import { feed, newFeed } from "./feed"
import { loadEngine } from "./load"
import { membershipStep } from "./log-step"
import { persistEngine } from "./persist"
import { pushLeaf } from "./push"
import { emptyRelay, stubRelay } from "./relay-stubs-testing"
import { depsOf, type Session, takeDeletedSpaces } from "./session"
import { GENERATION, otherWriterAddsAccount, setUpLocal } from "./session-testing"
import { syncStatus } from "./status"

/** The relay's 410 answer for a space it holds gone, with no notice served in the log. */
const GONE = {
	ok: false,
	code: "sync_relay_refused",
	status: 410,
	error: "gone",
	detail: { error: "gone", reason: "deleted" },
} as const

/** The relay's 410 answer for a lapsed space, with no notice served in the log. */
const LAPSED = {
	ok: false,
	code: "sync_relay_refused",
	status: 410,
	error: "gone",
	detail: { error: "gone", reason: "lapsed" },
} as const

/** A deletion notice for the session's own space, signed with `seed` (the owner's by default). */
async function noticeFor(session: Session, seed: Uint8Array = fromHex(session.keys.ed25519Seed)) {
	const loaded = must(await loadEngine(session.db, session.keys, depsOf(session)))
	return signDeletionNotice({
		spaceId: fromHex(loaded.state.spaceId),
		logHead: fromHex(loaded.state.logState.head),
		ed25519Seed: seed,
	})
}

/** A set-up device whose space the owner has deleted, persisted as a pull that accepted the notice leaves it. */
async function deletedSession(): Promise<Session> {
	const session = must(await setUpLocal(emptyRelay()))
	const loaded = must(await loadEngine(session.db, session.keys, depsOf(session)))
	const notice = signDeletionNotice({
		spaceId: fromHex(loaded.state.spaceId),
		logHead: fromHex(loaded.state.logState.head),
		ed25519Seed: fromHex(session.keys.ed25519Seed),
	})
	const f = newFeed(loaded.state, depsOf(session))
	await feed(f, { relay: "deletion", notice })
	persistEngine(session.db, f.state, loaded, {})
	return session
}

describe("a deleted space", () => {
	test("loads again, and status shows it deleted", async () => {
		const session = await deletedSession()
		const loaded = must(await loadEngine(session.db, session.keys, depsOf(session)))
		expect(loaded.state.deleted).toBe(true)
		const status = syncStatus(session.home, session.db)
		if (isAppError(status) || !status.setUp) throw new Error("expected a set-up status")
		expect(status.deleted).toBe(true)
		expect(() => statusOutput.parse(status)).not.toThrow()
	})

	test("a later pull makes no relay call and accepts no new deletion", async () => {
		const session = await deletedSession()
		const silent: Session = { ...session, relay: stubRelay({}) }
		const cycle = must(await pullCycle(silent))
		expect(cycle.deletedSpaces).toEqual([])
		expect(readSpace(session.db, session.keys.spaceId)?.meta.deleted).toBe(true)
	})

	test("a 410 with no notice in the log fails as refused and marks nothing deleted", async () => {
		const session = must(await setUpLocal(emptyRelay({ pull: async () => GONE })))
		const failed = await pullCycle(session)
		expect(isAppError(failed) ? failed.body.code : undefined).toBe("sync_relay_refused")
		expect(readSpace(session.db, session.keys.spaceId)?.meta.deleted).not.toBe(true)
	})

	test("a 410 whose notice a key that is not the owner's signed fails as refused, storing nothing", async () => {
		const base = must(await setUpLocal(emptyRelay()))
		const notice = await noticeFor(base, cryptoRandom(32))
		const relay = emptyRelay({
			readLog: async () => ({
				ok: true,
				status: 200,
				body: { entries: [], envelopes: [], more: false, notice },
				generation: GENERATION,
			}),
			pull: async () => GONE,
		})
		const session: Session = { ...base, relay, deletedSpaces: new Set() }
		const failed = await pullCycle(session)
		expect(isAppError(failed) ? failed.body.code : undefined).toBe("sync_relay_refused")
		expect(readSpace(session.db, session.keys.spaceId)?.meta.deleted).not.toBe(true)
		expect(session.deletedSpaces.size).toBe(0)
	})

	test("a lapsed 410 from the log read fails as refused and marks nothing deleted", async () => {
		const session = must(await setUpLocal(emptyRelay({ readLog: async () => LAPSED })))
		const failed = await pullCycle(session)
		expect(isAppError(failed) ? failed.body.code : undefined).toBe("sync_relay_refused")
		expect(readSpace(session.db, session.keys.spaceId)?.meta.deleted).not.toBe(true)
		expect(session.deletedSpaces.size).toBe(0)
	})

	test("a new generation and the owner's notice on one log read appends nothing back", async () => {
		const base = must(await setUpLocal(emptyRelay()))
		const notice = await noticeFor(base)
		const loaded = must(await loadEngine(base.db, base.keys, depsOf(base)))
		let appends = 0
		const relay = stubRelay({
			readLog: async () => ({
				ok: true,
				status: 200,
				body: { entries: [], envelopes: [], more: false, notice },
				generation: "cd".repeat(16),
			}),
			appendLog: async () => {
				appends += 1
				return { ok: false, code: "sync_relay_unreachable" }
			},
		})
		const session: Session = { ...base, relay, deletedSpaces: new Set() }
		const f = newFeed(loaded.state, depsOf(session))
		const accepted = await membershipStep(session, f)
		expect(isAppError(accepted)).toBe(false)
		expect(f.state.deleted).toBe(true)
		expect(appends).toBe(0)
	})

	test("push reports a deletion its first pull learns, once, and a later push calls no relay", async () => {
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
		const session: Session = { ...base, relay, deletedSpaces: new Set() }
		must(await pushLeaf(session))
		// What `sync push` reports: the session's record, sorted and cleared by the command.
		expect(takeDeletedSpaces(session)).toEqual([base.keys.spaceId])
		const silent: Session = { ...session, relay: stubRelay({}) }
		const again = must(await pushLeaf(silent))
		expect(again.cycle.deletedSpaces).toEqual([])
		expect(takeDeletedSpaces(silent)).toEqual([])
	})

	test("a deletion an inner pull learns on a stale answer reaches the push report through the session", async () => {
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
		const session: Session = { ...base, relay, deletedSpaces: new Set() }
		const pushed = must(await pushLeaf(session))
		// The last cycle alone saw no deletion: the stale answer's inner pull committed it, and `answer` dropped
		// that cycle, so only the session record carries it to the report.
		expect(pushed.cycle.deletedSpaces).toEqual([])
		expect(takeDeletedSpaces(session)).toEqual([base.keys.spaceId])
		expect(reads).toBe(2)
	})
})
