import { describe, expect, test } from "bun:test"
import { fromHex, signDeletionNotice } from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { readResignOwed } from "../store/resign-owed"
import { loadSpace } from "./load"
import { adminSpace } from "./member-admin-fixtures.test-support"
import { bobChangeOf, epochOneOf, householdWithBob, must } from "./member-fixtures.test-support"
import { type RelayPack, relayPack } from "./member-relay.test-support"
import { removeMember } from "./member-remove"
import { emptyRelay } from "./relay-stubs-testing"
import { depsOf, type Session } from "./session"
import { freshHome, makeKeys, sessionOn } from "./session-testing"
import { ownedRelay } from "./share-fixtures.test-support"
import { personalSpaceOf } from "./spaces"
import { device, NOW } from "./triggers-shared.test-support"

/** The refusal code a driver call gave, or undefined when it succeeded. */
function codeOf(outcome: unknown): string | undefined {
	return isAppError(outcome) ? outcome.body.code : undefined
}

/** A deletion notice for the space, signed with the owner's key at its current log head. */
async function deletionNotice(session: Session, spaceId: string) {
	const loaded = must(await loadSpace(session.db, spaceId, session.keys, depsOf(session)))
	return signDeletionNotice({
		spaceId: fromHex(spaceId),
		logHead: fromHex(loaded.state.logState.head),
		ed25519Seed: fromHex(session.keys.ed25519Seed),
	})
}

/**
 * Arms the pack's relay to serve the deletion notice on the space's log read, and records every later relay
 * call made for that space (#1585): the read that teaches the deletion does not count, any call after it does.
 */
function armDeletion(
	pack: RelayPack,
	spaceId: string,
	notice: ReturnType<typeof signDeletionNotice>,
): string[] {
	let learned = false
	const after: string[] = []
	const record = (method: string, id: string): void => {
		if (learned && id === spaceId) after.push(`${method} ${id}`)
	}
	const readLog = pack.relay.readLog.bind(pack.relay)
	const pull = pack.relay.pull.bind(pack.relay)
	const push = pack.relay.push.bind(pack.relay)
	const appendLog = pack.relay.appendLog.bind(pack.relay)
	Object.assign(pack.relay, {
		readLog: async (...args: Parameters<typeof readLog>) => {
			record("readLog", args[0])
			const answer = await readLog(...args)
			if (!answer.ok || args[0] !== spaceId) return answer
			learned = true
			return { ...answer, body: { ...answer.body, notice } }
		},
		pull: async (...args: Parameters<typeof pull>) => {
			record("pull", args[0])
			return pull(...args)
		},
		push: async (...args: Parameters<typeof push>) => {
			record("push", args[0])
			return push(...args)
		},
		appendLog: async (...args: Parameters<typeof appendLog>) => {
			record("appendLog", args[0])
			return appendLog(...args)
		},
	})
	return after
}

describe("sync remove refusals", () => {
	test("not set up", async () => {
		const session = sessionOn(freshHome(), await makeKeys("local"), emptyRelay(), NOW)
		const out = await removeMember(session, { spaceId: "ab".repeat(16), accountId: "bo" })
		expect(codeOf(out)).toBe("sync_not_set_up")
	})

	test("no such space", async () => {
		const session = await device(ownedRelay())
		const out = await removeMember(session, { spaceId: "cd".repeat(16), accountId: "bo" })
		expect(codeOf(out)).toBe("sync_no_such_space")
	})

	test("the personal space", async () => {
		const session = await device(ownedRelay())
		const personal = personalSpaceOf(session.db)
		if (personal === null) throw new Error("the fixture has no personal space")
		const out = await removeMember(session, { spaceId: personal, accountId: "bo" })
		expect(codeOf(out)).toBe("sync_personal_space")
	})

	test("itself, naming sync leave", async () => {
		const pack = relayPack()
		const { session, spaceId } = await householdWithBob(pack)
		const out = await removeMember(session, { spaceId, accountId: session.keys.accountId })
		expect(isAppError(out) && out.body.code).toBe("invalid_input")
		expect(isAppError(out) && out.body.path).toBe("member")
		expect(isAppError(out) && out.body.message).toBe("use sync leave")
	}, 60_000)

	test("a non-member", async () => {
		const pack = relayPack()
		const { session, spaceId } = await householdWithBob(pack)
		const out = await removeMember(session, { spaceId, accountId: "ghost" })
		expect(codeOf(out)).toBe("sync_no_such_member")
	}, 60_000)

	test("an admin removing an admin", async () => {
		const { session, spaceId } = await adminSpace()
		const out = await removeMember(session, { spaceId, accountId: "cy" })
		expect(codeOf(out)).toBe("sync_not_allowed")
		const dry = await removeMember(session, { spaceId, accountId: "cy", dryRun: true })
		expect(codeOf(dry)).toBe("sync_not_allowed")
	}, 60_000)
})

describe("sync remove --dry-run", () => {
	test("lists what the re-sign would vouch for and writes nothing", async () => {
		const pack = relayPack()
		const fixture = await householdWithBob(pack)
		const { keys, head } = await epochOneOf(fixture.session, fixture.spaceId)
		bobChangeOf({ pack, spaceId: fixture.spaceId, keys, head, bob: fixture.bob, id: "r1" })
		const before = must(
			await loadSpace(
				fixture.session.db,
				fixture.spaceId,
				fixture.session.keys,
				depsOf(fixture.session),
			),
		)
		const out = await removeMember(fixture.session, {
			spaceId: fixture.spaceId,
			accountId: "bob",
			dryRun: true,
		})
		if (isAppError(out)) throw new Error(`the dry run was refused: ${out.body.code}`)
		expect(out).toMatchObject({
			spaceId: fixture.spaceId,
			accountId: "bob",
			dryRun: true,
			skipped: 0,
			unreadable: 0,
		})
		if (!("records" in out)) throw new Error("the dry run held no records list")
		expect(out.records).toContainEqual({ type: "sync.note", id: "r1", deleted: false })
		const after = must(
			await loadSpace(
				fixture.session.db,
				fixture.spaceId,
				fixture.session.keys,
				depsOf(fixture.session),
			),
		)
		expect(after.state.logState.n).toBe(before.state.logState.n)
		expect(readResignOwed(fixture.session.db, fixture.spaceId)).toEqual([])
	})
})

describe("sync remove on a space its own pull learns is deleted (#1585)", () => {
	test("the dry run refuses it and makes no relay call for the space after the log read that taught it", async () => {
		const pack = relayPack()
		const { session, spaceId } = await householdWithBob(pack)
		// The space is not stored deleted yet: only the dry run's own pull, serving the owner's notice on its
		// log read, teaches this device. The scan that pull used to feed must never reach the relay from here.
		const after = armDeletion(pack, spaceId, await deletionNotice(session, spaceId))
		const out = await removeMember(session, { spaceId, accountId: "bob", dryRun: true })
		expect(codeOf(out)).toBe("sync_space_deleted")
		expect(after).toEqual([])
	}, 60_000)

	test("the remove refuses it and posts nothing after the pull that taught it", async () => {
		const pack = relayPack()
		const { session, spaceId } = await householdWithBob(pack)
		const after = armDeletion(pack, spaceId, await deletionNotice(session, spaceId))
		const out = await removeMember(session, { spaceId, accountId: "bob" })
		expect(codeOf(out)).toBe("sync_space_deleted")
		expect(after).toEqual([])
	}, 60_000)
})
