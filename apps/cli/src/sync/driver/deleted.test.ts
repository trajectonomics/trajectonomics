import { describe, expect, test } from "bun:test"
import { fromHex, signDeletionNotice } from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { must } from "../../store/testing"
import { statusOutput } from "../output/status"
import { readSpace } from "../store/tables"
import { pullCycle } from "./cycle"
import { feed, newFeed } from "./feed"
import { loadEngine } from "./load"
import { persistEngine } from "./persist"
import { emptyRelay, stubRelay } from "./relay-stubs-testing"
import { depsOf, type Session } from "./session"
import { setUpLocal } from "./session-testing"
import { syncStatus } from "./status"

/** The relay's 410 answer for a space it holds gone, with no notice served in the log. */
const GONE = {
	ok: false,
	code: "sync_relay_refused",
	status: 410,
	error: "gone",
	detail: { error: "gone", reason: "deleted" },
} as const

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
})
