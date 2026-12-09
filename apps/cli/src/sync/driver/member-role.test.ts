import { describe, expect, test } from "bun:test"
import { isAppError } from "../../errors"
import { adminSpace } from "./member-admin-fixtures.test-support"
import { bobChangeOf, epochOneOf, householdWithBob } from "./member-fixtures.test-support"
import { relayPack } from "./member-relay.test-support"
import { setRoleMember } from "./member-role"
import { householdWithUnvouchedMember } from "./member-role-fixtures.test-support"
import { emptyRelay } from "./relay-stubs-testing"
import { freshHome, makeKeys, sessionOn } from "./session-testing"
import { ownedRelay } from "./share-fixtures.test-support"
import { personalSpaceOf } from "./spaces"
import { device, NOW } from "./triggers-shared.test-support"

/** The refusal code a driver call gave, or undefined when it succeeded. */
function codeOf(outcome: unknown): string | undefined {
	return isAppError(outcome) ? outcome.body.code : undefined
}

describe("sync set-role refusals", () => {
	test("not set up", async () => {
		const session = sessionOn(freshHome(), await makeKeys("local"), emptyRelay(), NOW)
		const out = await setRoleMember(session, {
			spaceId: "ab".repeat(16),
			accountId: "bo",
			role: "reader",
		})
		expect(codeOf(out)).toBe("sync_not_set_up")
	})

	test("no such space", async () => {
		const session = await device(ownedRelay())
		const out = await setRoleMember(session, {
			spaceId: "cd".repeat(16),
			accountId: "bo",
			role: "reader",
		})
		expect(codeOf(out)).toBe("sync_no_such_space")
	})

	test("the personal space", async () => {
		const session = await device(ownedRelay())
		const personal = personalSpaceOf(session.db)
		if (personal === null) throw new Error("the fixture has no personal space")
		const out = await setRoleMember(session, { spaceId: personal, accountId: "bo", role: "reader" })
		expect(codeOf(out)).toBe("sync_personal_space")
	})

	test("itself", async () => {
		const pack = relayPack()
		const { session, spaceId } = await householdWithBob(pack)
		const out = await setRoleMember(session, {
			spaceId,
			accountId: session.keys.accountId,
			role: "reader",
		})
		expect(isAppError(out) && out.body.code).toBe("invalid_input")
		expect(isAppError(out) && out.body.path).toBe("member")
	}, 60_000)

	test("a non-member", async () => {
		const pack = relayPack()
		const { session, spaceId } = await householdWithBob(pack)
		const out = await setRoleMember(session, { spaceId, accountId: "ghost", role: "reader" })
		expect(codeOf(out)).toBe("sync_no_such_member")
	}, 60_000)

	test("the same role", async () => {
		const pack = relayPack()
		const { session, spaceId } = await householdWithBob(pack)
		const out = await setRoleMember(session, { spaceId, accountId: "bob", role: "writer" })
		expect(isAppError(out) && out.body.code).toBe("invalid_input")
		expect(isAppError(out) && out.body.path).toBe("role")
	}, 60_000)

	test("an admin setting the owner's role", async () => {
		const { session, spaceId } = await adminSpace()
		const out = await setRoleMember(session, { spaceId, accountId: "inviter", role: "writer" })
		expect(codeOf(out)).toBe("sync_not_allowed")
	}, 60_000)

	test("an admin setting another admin's role", async () => {
		const { session, spaceId } = await adminSpace()
		const out = await setRoleMember(session, { spaceId, accountId: "cy", role: "writer" })
		expect(codeOf(out)).toBe("sync_not_allowed")
	}, 60_000)

	test("a promotion to admin the owner has not vouched for", async () => {
		const pack = relayPack()
		const { session, spaceId } = await householdWithUnvouchedMember(pack)
		const out = await setRoleMember(session, { spaceId, accountId: "dave", role: "admin" })
		expect(codeOf(out)).toBe("sync_keys_not_vouched")
	}, 60_000)
})

describe("sync set-role", () => {
	test("a demotion to reader starts an epoch and re-signs; a promotion back owes none", async () => {
		const pack = relayPack()
		const fixture = await householdWithBob(pack)
		const { keys, head } = await epochOneOf(fixture.session, fixture.spaceId)
		bobChangeOf({ pack, spaceId: fixture.spaceId, keys, head, bob: fixture.bob, id: "r1" })
		const demoted = await setRoleMember(fixture.session, {
			spaceId: fixture.spaceId,
			accountId: "bob",
			role: "reader",
		})
		if (isAppError(demoted)) throw new Error(`the demotion was refused: ${demoted.body.code}`)
		expect(demoted).toMatchObject({
			spaceId: fixture.spaceId,
			accountId: "bob",
			from: "writer",
			to: "reader",
			newEpoch: true,
		})
		expect(demoted.resign?.resigned).toBeGreaterThanOrEqual(1)
		const promoted = await setRoleMember(fixture.session, {
			spaceId: fixture.spaceId,
			accountId: "bob",
			role: "writer",
		})
		if (isAppError(promoted)) throw new Error(`the promotion was refused: ${promoted.body.code}`)
		expect(promoted).toMatchObject({ from: "reader", to: "writer", newEpoch: false, resign: null })
	}, 60_000)

	test("a promotion to admin the owner vouched for starts no epoch and owes no re-sign", async () => {
		const pack = relayPack()
		const { session, spaceId } = await householdWithBob(pack)
		const out = await setRoleMember(session, { spaceId, accountId: "bob", role: "admin" })
		if (isAppError(out)) throw new Error(`the promotion was refused: ${out.body.code}`)
		expect(out).toMatchObject({
			spaceId,
			accountId: "bob",
			from: "writer",
			to: "admin",
			newEpoch: false,
			resign: null,
		})
		expect(out.n).toBe(2)
	}, 60_000)
})
