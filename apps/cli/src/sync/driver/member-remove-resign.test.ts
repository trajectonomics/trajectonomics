import { describe, expect, test } from "bun:test"
import { type PushChange, toBase64url } from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import type { RelayRefused } from "../relay/transport"
import { readResignOwed } from "../store/resign-owed"
import { bobChangeOf, epochOneOf, householdWithBob, must } from "./member-fixtures.test-support"
import { type RelayPack, relayPack } from "./member-relay.test-support"
import { type Removed, removeMember } from "./member-remove"

type Fixture = Awaited<ReturnType<typeof householdWithBob>>
type ReplyOf = (first: PushChange) => RelayRefused

async function seedBob(pack: RelayPack, fixture: Fixture, count: number): Promise<void> {
	const { keys, head } = await epochOneOf(fixture.session, fixture.spaceId)
	for (let index = 0; index < count; index++)
		bobChangeOf({ pack, spaceId: fixture.spaceId, keys, head, bob: fixture.bob, id: `r${index}` })
}

function refuseRemovePost(pack: RelayPack, times: number): void {
	const post = pack.relay.appendLog.bind(pack.relay)
	let refused = 0
	Object.assign(pack.relay, {
		appendLog: async (...args: Parameters<typeof post>) => {
			if (args[1].kind === "remove" && refused < times) {
				refused++
				return {
					ok: false,
					code: "sync_relay_refused",
					status: 409,
					error: "not-head",
					detail: null,
				} as const
			}
			return post(...args)
		},
	})
}

function refuseCausePushes(pack: RelayPack, replyOf: ReplyOf, times: number): void {
	const push = pack.relay.push.bind(pack.relay)
	let refused = 0
	Object.assign(pack.relay, {
		push: async (...args: Parameters<typeof push>) => {
			const first = args[1][0]
			if (refused < times && first !== undefined && args[1].some((c) => c.cause !== undefined)) {
				refused++
				return replyOf(first)
			}
			return push(...args)
		},
	})
}

describe("sync remove, through the relay's answers", () => {
	test("a 409 on the remove post retries once and re-signs", async () => {
		const pack = relayPack()
		const fixture = await householdWithBob(pack)
		const { session, spaceId } = fixture
		await seedBob(pack, fixture, 2)
		refuseRemovePost(pack, 1)
		const removed = must(await removeMember(session, { spaceId, accountId: "bob" })) as Removed
		expect(removed.resign.resigned).toBe(2)
	}, 60_000)

	test("a second 409 on the remove post is sync_busy, with nothing owed", async () => {
		const pack = relayPack()
		const fixture = await householdWithBob(pack)
		const { session, spaceId } = fixture
		await seedBob(pack, fixture, 2)
		refuseRemovePost(pack, 2)
		const out = await removeMember(session, { spaceId, accountId: "bob" })
		expect(isAppError(out) ? out.body.code : undefined).toBe("sync_busy")
		expect(readResignOwed(session.db, spaceId)).toEqual([])
	}, 60_000)

	test("a 422 wrong-epoch on the re-sign push reloads and re-signs", async () => {
		const pack = relayPack()
		const fixture = await householdWithBob(pack)
		const { session, spaceId } = fixture
		await seedBob(pack, fixture, 2)
		refuseCausePushes(
			pack,
			() => ({
				ok: false,
				code: "sync_relay_refused",
				status: 422,
				error: "rejected",
				detail: { error: "rejected", problem: "wrong-epoch" },
			}),
			1,
		)
		const removed = must(await removeMember(session, { spaceId, accountId: "bob" })) as Removed
		expect(removed.resign.resigned).toBe(2)
	}, 60_000)

	test("stale answers past three rounds give sync_push_conflict", async () => {
		const pack = relayPack()
		const fixture = await householdWithBob(pack)
		const { session, spaceId } = fixture
		await seedBob(pack, fixture, 2)
		refuseCausePushes(
			pack,
			(first) => ({
				ok: false,
				code: "sync_relay_refused",
				status: 409,
				error: "stale",
				detail: { stale: [toBase64url(first.blind_id)] },
			}),
			Number.POSITIVE_INFINITY,
		)
		const out = await removeMember(session, { spaceId, accountId: "bob" })
		expect(isAppError(out) ? out.body.code : undefined).toBe("sync_push_conflict")
	}, 60_000)
})
