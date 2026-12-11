import { describe, expect, test } from "bun:test"
import { type JsonObject, type LogState, type Role, toHex } from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { addResignOwed, readResignOwed } from "../store/resign-owed"
import { readSpace, writeSpace } from "../store/tables"
import { runDuties } from "./duties"
import { appendEntry } from "./member-entry"
import { bobChangeOf, epochOneOf, householdWithBob, must } from "./member-fixtures.test-support"
import { type RelayPack, relayPack } from "./member-relay.test-support"
import { type Removed, removeMember } from "./member-remove"
import { pushLeaf } from "./push"
import { resignEntry } from "./resign"
import type { Session } from "./session"
import { editSpace } from "./shared"

/** How many changes carrying a cause the pack's relay has accepted, across every batch. */
function causeAccepted(pack: RelayPack): number {
	return pack.accepted.filter((batch) => batch[0]?.cause !== undefined).flat().length
}

type Fixture = Awaited<ReturnType<typeof householdWithBob>>

/** Seeds `count` of bob's changes on the pack's relay, at the head he was added under; returns the last `seq`. */
async function seedBob(pack: RelayPack, fixture: Fixture, count: number): Promise<number> {
	const { keys, head } = await epochOneOf(fixture.session, fixture.spaceId)
	let last = 0
	for (let index = 0; index < count; index++) {
		last = bobChangeOf({
			pack,
			spaceId: fixture.spaceId,
			keys,
			head,
			bob: fixture.bob,
			id: `r${index}`,
		}).seq
	}
	return last
}

/** Rewrites the stored log state so this account holds `role` in the space, as a pull that demoted it would leave. */
function setStoredRole(session: Session, spaceId: string, role: Role): void {
	const stored = readSpace(session.db, spaceId)
	if (stored === null) throw new Error("the fixture space holds no stored state")
	const logState = stored.meta.logState as unknown as LogState
	const demoted: LogState = {
		...logState,
		members: logState.members.map((member) =>
			member.account_id === session.keys.accountId ? { ...member, role } : member,
		),
	}
	writeSpace(session.db, {
		...stored,
		meta: { ...stored.meta, logState: demoted as unknown as JsonObject },
	})
}

describe("the re-sign duty, through the driver", () => {
	test("a stopped-then-resumed re-sign pushes only the rest", async () => {
		const pack = relayPack()
		const fixture = await householdWithBob(pack)
		const cutoff = await seedBob(pack, fixture, 501)
		pack.mode.failCauseAfterFirstBatch = true
		const stopped = await removeMember(fixture.session, {
			spaceId: fixture.spaceId,
			accountId: "bob",
		})
		expect(isAppError(stopped)).toBe(true)
		expect(causeAccepted(pack)).toBe(500)
		const owed = readResignOwed(fixture.session.db, fixture.spaceId)
		expect(owed).toHaveLength(1)
		expect(owed[0]).toMatchObject({ n: 2 })
		expect(owed[0]?.cutoff).toBeGreaterThanOrEqual(cutoff)
		pack.mode.failCauseAfterFirstBatch = false
		const resumed = must(await pushLeaf(fixture.session))
		expect(resumed.duties.resigned).toEqual([
			{ spaceId: fixture.spaceId, entry: 2, resigned: 1, skipped: 0, unreadable: 0 },
		])
		expect(causeAccepted(pack)).toBe(501)
		expect(readResignOwed(fixture.session.db, fixture.spaceId)).toEqual([])
	}, 120_000)

	test("a rerun pushes nothing", async () => {
		const pack = relayPack()
		const fixture = await householdWithBob(pack)
		await seedBob(pack, fixture, 2)
		const removed = must(
			await removeMember(fixture.session, { spaceId: fixture.spaceId, accountId: "bob" }),
		) as Removed
		expect(removed.resign).toEqual({ entry: 2, resigned: 2, skipped: 0, unreadable: 0 })
		const before = causeAccepted(pack)
		const again = must(await resignEntry(fixture.session, fixture.spaceId, { n: 2, cutoff: 2 }))
		expect(again).toEqual({ entry: 2, resigned: 0, skipped: 0, unreadable: 0 })
		expect(causeAccepted(pack)).toBe(before)
	}, 60_000)

	test("a 409 on the first batch rescans and succeeds", async () => {
		const pack = relayPack()
		const fixture = await householdWithBob(pack)
		await seedBob(pack, fixture, 2)
		pack.mode.staleFirst = true
		const removed = must(
			await removeMember(fixture.session, { spaceId: fixture.spaceId, accountId: "bob" }),
		) as Removed
		expect(removed.resign.resigned).toBe(2)
		expect(causeAccepted(pack)).toBe(2)
	}, 60_000)

	test("cause-refused drops that change and re-signs the rest", async () => {
		const pack = relayPack()
		const fixture = await householdWithBob(pack)
		await seedBob(pack, fixture, 2)
		pack.mode.causeRefusedFirst = true
		const removed = must(
			await removeMember(fixture.session, { spaceId: fixture.spaceId, accountId: "bob" }),
		) as Removed
		expect(removed.resign).toEqual({ entry: 2, resigned: 1, skipped: 0, unreadable: 1 })
	}, 60_000)

	test("a lost reply to the remove keeps the re-sign owed, and the next push runs it", async () => {
		const pack = relayPack()
		const fixture = await householdWithBob(pack)
		await seedBob(pack, fixture, 1)
		const post = pack.relay.appendLog.bind(pack.relay)
		Object.assign(pack.relay, {
			appendLog: async (...args: Parameters<typeof post>) => {
				await post(...args)
				return { ok: false, code: "sync_relay_unreachable" } as const
			},
		})
		const lost = await removeMember(fixture.session, {
			spaceId: fixture.spaceId,
			accountId: "bob",
		})
		expect(isAppError(lost) ? lost.body.code : undefined).toBe("sync_relay_unreachable")
		expect(readResignOwed(fixture.session.db, fixture.spaceId)).toHaveLength(1)
		const resumed = must(await pushLeaf(fixture.session))
		expect(resumed.duties.resigned).toEqual([
			{ spaceId: fixture.spaceId, entry: 2, resigned: 1, skipped: 0, unreadable: 0 },
		])
		expect(readResignOwed(fixture.session.db, fixture.spaceId)).toEqual([])
	}, 60_000)

	test("an item whose post never landed is dropped", async () => {
		const pack = relayPack()
		const { session, spaceId } = await householdWithBob(pack)
		addResignOwed(session.db, spaceId, { n: 99, cutoff: 0 })
		const duties = must(await runDuties(session))
		expect(duties).toEqual({ rotated: [], resigned: [], summaries: [] })
		expect(readResignOwed(session.db, spaceId)).toEqual([])
	}, 60_000)

	test("cause-refused counts the rest unreadable once this account no longer administers", async () => {
		const pack = relayPack()
		const fixture = await householdWithBob(pack)
		const { session, spaceId } = fixture
		await seedBob(pack, fixture, 2)
		must(await appendEntry(session, spaceId, "remove", { account_id: "bob" }))
		setStoredRole(session, spaceId, "writer")
		pack.mode.causeRefusedFirst = true
		const item = readResignOwed(session.db, spaceId)[0]
		if (item === undefined) throw new Error("the remove owed no re-sign")
		const summary = must(await resignEntry(session, spaceId, item))
		expect(summary).toEqual({ entry: 2, resigned: 0, skipped: 0, unreadable: 2 })
	}, 60_000)

	test("a remove posted again at the same n refreshes the cutoff, so a change between the cutoffs is re-signed", async () => {
		const pack = relayPack()
		const fixture = await householdWithBob(pack)
		await seedBob(pack, fixture, 1)
		const post = pack.relay.appendLog.bind(pack.relay)
		let dropNextRemove = true
		Object.assign(pack.relay, {
			appendLog: async (...args: Parameters<typeof post>) => {
				if (dropNextRemove && args[1].kind === "remove") {
					dropNextRemove = false
					return { ok: false, code: "sync_relay_unreachable" } as const
				}
				return post(...args)
			},
		})
		const { session, spaceId } = fixture
		const first = await appendEntry(session, spaceId, "remove", { account_id: "bob" })
		expect(isAppError(first) ? first.body.code : undefined).toBe("sync_relay_unreachable")
		const owedFirst = readResignOwed(session.db, spaceId)
		expect(owedFirst).toEqual([{ n: 2, cutoff: expect.any(Number) }])
		const firstCutoff = owedFirst[0]?.cutoff
		if (firstCutoff === undefined) throw new Error("the first post owed no re-sign")
		const { keys, head } = await epochOneOf(session, spaceId)
		const between = bobChangeOf({ pack, spaceId, keys, head, bob: fixture.bob, id: "r-between" })
		expect(between.seq).toBeGreaterThan(firstCutoff)
		const posted = must(await appendEntry(session, spaceId, "remove", { account_id: "bob" }))
		expect(posted.n).toBe(2)
		const owedSecond = readResignOwed(session.db, spaceId)
		expect(owedSecond[0]?.cutoff).toBeGreaterThanOrEqual(between.seq)
		const pushed = must(await pushLeaf(session))
		expect(pushed.duties.resigned).toEqual([
			{ spaceId, entry: 2, resigned: 2, skipped: 0, unreadable: 0 },
		])
		const held = pack.store.get(toHex(between.blind_id))
		expect(held?.author).toBe(session.keys.accountId)
		expect(held?.cause).toBe(2)
		expect([...pack.store.values()].filter((change) => change.author === "bob")).toEqual([])
		expect(readResignOwed(session.db, spaceId)).toEqual([])
	}, 60_000)

	test("a persist keeps resign across an engine save", async () => {
		const pack = relayPack()
		const { session, spaceId } = await householdWithBob(pack)
		addResignOwed(session.db, spaceId, { n: 7, cutoff: 3 })
		const written = await editSpace(session, spaceId, [
			{ type: "sync.card", id: session.keys.accountId, field: "name", value: "Ann" },
		])
		expect(written).toBeUndefined()
		expect(readResignOwed(session.db, spaceId)).toEqual([{ n: 7, cutoff: 3 }])
	}, 60_000)
})
