import { describe, expect, test } from "bun:test"
import {
	authorEntry,
	entryHash,
	type LogEntry,
	makeIdentity,
	replayLog,
	toBase64url,
	toHex,
} from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { newPersonalSpace } from "../keys/space"
import { cryptoRandom } from "../random"
import { readResignOwed } from "../store/resign-owed"
import { logEnvelopes } from "./invited-epoch.test-support"
import { loadSpace } from "./load"
import { bobChangeOf, epochOneOf, householdWithBob, must } from "./member-fixtures.test-support"
import { relayPack } from "./member-relay.test-support"
import { removeMember } from "./member-remove"
import { emptyRelay } from "./relay-stubs-testing"
import { depsOf, type Session } from "./session"
import { freshHome, GENERATION, makeKeys, sessionOn } from "./session-testing"
import { ownedRelay, reply } from "./share-fixtures.test-support"
import { editSpace, publicKeysHexOf } from "./shared"
import { personalSpaceOf } from "./spaces"
import { startSpace } from "./start-space"
import { device, NOW } from "./triggers-shared.test-support"

/** The refusal code a driver call gave, or undefined when it succeeded. */
function codeOf(outcome: unknown): string | undefined {
	return isAppError(outcome) ? outcome.body.code : undefined
}

/** A space `local` holds as an admin (not its owner), with `cy` an admin too, stood up from `inviter`'s log. */
async function adminSpace(): Promise<{ readonly session: Session; readonly spaceId: string }> {
	const inviter = makeIdentity(cryptoRandom)
	const made = await newPersonalSpace({
		accountId: "inviter",
		identity: inviter,
		random: cryptoRandom,
	})
	const entries: LogEntry[] = [made.genesis]
	const envelopes = [...logEnvelopes(0, made.envelopes)]
	const epochKeys = new Map([[1, { spaceKey: made.spaceKey, indexKey: made.indexKey }]])
	const cy = makeIdentity(cryptoRandom)
	const pack = relayPack({
		readLog: async (id, after) =>
			reply(
				id === made.spaceId
					? {
							entries: entries.filter((entry) => after === undefined || entry.n > after),
							envelopes,
							more: false,
						}
					: { entries: [], envelopes: [], more: false },
			),
	})
	const session = await device(pack.relay)
	pack.spaceId = made.spaceId
	const addAdmin = async (
		accountId: string,
		publicKeys: { readonly x25519: string; readonly ed25519: string },
	): Promise<void> => {
		const replayed = replayLog(entries, { spaceId: made.spaceId })
		if (!replayed.ok) throw new Error("the fixture log does not replay")
		const added = await authorEntry({
			state: replayed.state,
			author: { accountId: "inviter", signingSeed: inviter.ed25519Seed },
			kind: "add",
			body: {
				account_id: accountId,
				public_keys: publicKeys,
				role: "admin",
				history: "all",
			},
			epochKeys,
			random: cryptoRandom,
		})
		if (!added.ok) throw new Error("the fixture add was refused")
		entries.push(added.entry)
		envelopes.push(...logEnvelopes(added.entry.n, added.envelopes))
	}
	await addAdmin("local", publicKeysHexOf(session.keys))
	await addAdmin("cy", { x25519: toHex(cy.x25519Public), ed25519: toHex(cy.ed25519Public) })
	const started = await startSpace(session, made.spaceId, "household", {
		entries,
		envelopes,
		generation: GENERATION,
	})
	if (started !== undefined)
		throw new Error(`the fixture space did not start: ${started.body.code}`)
	const personal = personalSpaceOf(session.db)
	if (personal === null) throw new Error("the fixture has no personal space")
	const joined = await editSpace(session, personal, [
		{
			type: "sync.joined",
			id: made.spaceId,
			field: "genesis",
			value: toBase64url(entryHash(made.genesis)),
		},
		{ type: "sync.joined", id: made.spaceId, field: "inviter", value: "inviter" },
		{ type: "sync.joined", id: made.spaceId, field: "kind", value: "household" },
	])
	if (joined !== undefined) throw new Error("the fixture's joined record did not write")
	return { session, spaceId: made.spaceId }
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
