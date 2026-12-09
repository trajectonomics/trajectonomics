import { describe, expect, test } from "bun:test"
import { isAppError } from "../../errors"
import { readResignOwed } from "../store/resign-owed"
import { loadSpace } from "./load"
import { adminSpace } from "./member-admin-fixtures.test-support"
import { bobChangeOf, epochOneOf, householdWithBob, must } from "./member-fixtures.test-support"
import { relayPack } from "./member-relay.test-support"
import { removeMember } from "./member-remove"
import { emptyRelay } from "./relay-stubs-testing"
import { depsOf } from "./session"
import { freshHome, makeKeys, sessionOn } from "./session-testing"
import { ownedRelay } from "./share-fixtures.test-support"
import { personalSpaceOf } from "./spaces"
import { device, NOW } from "./triggers-shared.test-support"

/** The refusal code a driver call gave, or undefined when it succeeded. */
function codeOf(outcome: unknown): string | undefined {
	return isAppError(outcome) ? outcome.body.code : undefined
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
