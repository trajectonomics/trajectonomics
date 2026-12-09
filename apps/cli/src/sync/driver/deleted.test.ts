import { describe, expect, test } from "bun:test"
import { fromHex, signDeletionNotice } from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { must } from "../../store/testing"
import { statusOutput } from "../output/status"
import { cryptoRandom } from "../random"
import { readSpace, writeSpace } from "../store/tables"
import { pullCycle } from "./cycle"
import { reportUntoldDeleted } from "./deleted-told"
import { feed, newFeed } from "./feed"
import { loadEngine } from "./load"
import { membershipStep } from "./log-step"
import { persistEngine } from "./persist"
import { emptyRelay, stubRelay } from "./relay-stubs-testing"
import { depsOf, type Session } from "./session"
import { GENERATION, setUpLocal } from "./session-testing"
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

/** A reporting pull run, as `sync pull` ends one: the cycle, then the untold-deleted report that marks them told. */
async function pullReports(session: Session): Promise<string[]> {
	must(await pullCycle(session))
	return must(await reportUntoldDeleted(session))
}

describe("a deleted space", () => {
	test("loads again, and status shows it deleted", async () => {
		const session = await deletedSession()
		const loaded = must(await loadEngine(session.db, session.keys, depsOf(session)))
		expect(loaded.state.deleted).toBe(true)
		const status = syncStatus(session.home, session.db)
		if (isAppError(status) || !status.setUp) throw new Error("expected a set-up status")
		expect(status.deleted).toBe(true)
		expect(status.deletedTold).toBe(false)
		expect(() => statusOutput.parse(status)).not.toThrow()
	})

	test("a later pull makes no relay call, tells the deletion once, and later pulls tell nothing", async () => {
		const session = await deletedSession()
		const silent: Session = { ...session, relay: stubRelay({}) }
		expect(await pullReports(silent)).toEqual([session.keys.spaceId])
		expect(readSpace(session.db, session.keys.spaceId)?.meta.deletedTold).toBe(true)
		expect(await pullReports(silent)).toEqual([])
		expect(readSpace(session.db, session.keys.spaceId)?.meta.deleted).toBe(true)
	})

	test("a stored row written before deletedTold existed loads as not told, and the next pull tells it", async () => {
		const session = await deletedSession()
		const row = readSpace(session.db, session.keys.spaceId)
		if (row === null) throw new Error("the deleted space has no sync state")
		const meta: Record<string, unknown> = { ...row.meta }
		delete meta["deletedTold"]
		writeSpace(session.db, { ...row, meta: meta as unknown as typeof row.meta })
		expect(readSpace(session.db, session.keys.spaceId)?.meta.deletedTold).toBe(false)
		const silent: Session = { ...session, relay: stubRelay({}) }
		expect(await pullReports(silent)).toEqual([session.keys.spaceId])
		expect(await pullReports(silent)).toEqual([])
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
		const session: Session = { ...base, relay }
		const failed = await pullCycle(session)
		expect(isAppError(failed) ? failed.body.code : undefined).toBe("sync_relay_refused")
		expect(readSpace(session.db, session.keys.spaceId)?.meta.deleted).not.toBe(true)
		expect(readSpace(session.db, session.keys.spaceId)?.meta.deletedTold).not.toBe(true)
	})

	test("a lapsed 410 from the log read fails as refused and marks nothing deleted", async () => {
		const session = must(await setUpLocal(emptyRelay({ readLog: async () => LAPSED })))
		const failed = await pullCycle(session)
		expect(isAppError(failed) ? failed.body.code : undefined).toBe("sync_relay_refused")
		expect(readSpace(session.db, session.keys.spaceId)?.meta.deleted).not.toBe(true)
		expect(readSpace(session.db, session.keys.spaceId)?.meta.deletedTold).not.toBe(true)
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
		const session: Session = { ...base, relay }
		const f = newFeed(loaded.state, depsOf(session))
		const accepted = await membershipStep(session, f)
		expect(isAppError(accepted)).toBe(false)
		expect(f.state.deleted).toBe(true)
		expect(appends).toBe(0)
	})
})
