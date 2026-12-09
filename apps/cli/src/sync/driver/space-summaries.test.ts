import { describe, expect, test } from "bun:test"
import {
	authorEntry,
	entryHash,
	makeIdentity,
	replayLog,
	toBase64url,
} from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { newPersonalSpace } from "../keys/space"
import { cryptoRandom } from "../random"
import { logEnvelopes } from "./invited-epoch.test-support"
import { householdWithBob, must } from "./member-fixtures.test-support"
import { relayPack } from "./member-relay.test-support"
import { MONTH_SUMMARY, PLAN_SUMMARY } from "./plan-summary"
import { fieldOf, shareValues } from "./record-values"
import { emptyRelay } from "./relay-stubs-testing"
import type { Session } from "./session"
import { freshHome, GENERATION, makeKeys, sessionOn } from "./session-testing"
import { ownedRelay, reply } from "./share-fixtures.test-support"
import { editSpace, liveRecord, publicKeysHexOf } from "./shared"
import { createSpace } from "./space-create"
import { setSpaceSummaries } from "./space-summaries"
import { personalSpaceOf } from "./spaces"
import { startSpace } from "./start-space"
import { device, NOW } from "./triggers-shared.test-support"

/** The refusal code a driver call gave, or undefined when it succeeded. */
function codeOf(outcome: unknown): string | undefined {
	return isAppError(outcome) ? outcome.body.code : undefined
}

async function writeAll(session: Session, spaceId: string, edits: Parameters<typeof editSpace>[2]) {
	const written = await editSpace(session, spaceId, edits)
	if (written !== undefined)
		throw new Error(`the fixture records did not write: ${written.body.code}`)
}

/** A summary space another account owns, holding this device as its reader, started on this device. */
async function readerSummary() {
	const inviter = makeIdentity(cryptoRandom)
	const made = await newPersonalSpace({
		accountId: "inviter",
		identity: inviter,
		random: cryptoRandom,
	})
	const entries = [made.genesis]
	const envelopes = [...logEnvelopes(0, made.envelopes)]
	const epochKeys = new Map([[1, { spaceKey: made.spaceKey, indexKey: made.indexKey }]])
	const pack = relayPack({
		readLog: async (id, after) =>
			reply(
				id === made.spaceId
					? {
							entries: entries.filter((e) => after === undefined || e.n > after),
							envelopes,
							more: false,
						}
					: { entries: [], envelopes: [], more: false },
			),
	})
	pack.spaceId = made.spaceId
	const session = await device(pack.relay)
	const replayed = replayLog(entries, { spaceId: made.spaceId })
	if (!replayed.ok) throw new Error("the fixture log does not replay")
	const added = await authorEntry({
		state: replayed.state,
		author: { accountId: "inviter", signingSeed: inviter.ed25519Seed },
		kind: "add",
		body: {
			account_id: session.keys.accountId,
			public_keys: publicKeysHexOf(session.keys),
			role: "reader",
			history: "all",
		},
		epochKeys,
		random: cryptoRandom,
	})
	if (!added.ok) throw new Error("the fixture add was refused")
	entries.push(added.entry)
	envelopes.push(...logEnvelopes(added.entry.n, added.envelopes))
	const started = await startSpace(session, made.spaceId, "summary", {
		entries: [...entries],
		envelopes: [...envelopes],
		generation: GENERATION,
	})
	if (started !== undefined)
		throw new Error(`the fixture space did not start: ${started.body.code}`)
	const personal = personalSpaceOf(session.db)
	if (personal === null) throw new Error("the fixture has no personal space")
	await writeAll(session, personal, [
		{
			type: "sync.joined",
			id: made.spaceId,
			field: "genesis",
			value: toBase64url(entryHash(made.genesis)),
		},
		{ type: "sync.joined", id: made.spaceId, field: "inviter", value: "inviter" },
		{ type: "sync.joined", id: made.spaceId, field: "kind", value: "summary" },
	])
	await writeAll(session, made.spaceId, [
		{ type: "sync.space", id: "space", field: "name", value: "Plan" },
		{ type: "sync.space", id: "space", field: "kind", value: "summary" },
		{ type: "sync.space", id: "space", field: "summaries", value: [PLAN_SUMMARY] },
	])
	return { session, spaceId: made.spaceId }
}

/** A summary space this account owns, with the plan summary on. */
async function ownerSummary() {
	const pack = relayPack()
	const session = await device(pack.relay)
	const made = must(
		await createSpace(session, {
			kind: "summary",
			name: "Plan",
			myName: "Ann",
			summaries: [PLAN_SUMMARY],
		}),
	)
	pack.spaceId = made.spaceId
	return { session, spaceId: made.spaceId }
}

describe("sync space summaries refusals", () => {
	test("not set up", async () => {
		const session = sessionOn(freshHome(), await makeKeys("local"), emptyRelay(), NOW)
		const out = await setSpaceSummaries(session, {
			spaceId: "ab".repeat(16),
			summaries: [],
			none: true,
		})
		expect(codeOf(out)).toBe("sync_not_set_up")
	})

	test("no such space", async () => {
		const session = await device(ownedRelay())
		const out = await setSpaceSummaries(session, {
			spaceId: "cd".repeat(16),
			summaries: [],
			none: true,
		})
		expect(codeOf(out)).toBe("sync_no_such_space")
	})

	test("not a summary space", async () => {
		const fixture = await householdWithBob(relayPack())
		const out = await setSpaceSummaries(fixture.session, {
			spaceId: fixture.spaceId,
			summaries: [],
			none: true,
		})
		expect(codeOf(out)).toBe("sync_not_a_summary_space")
	}, 60_000)

	test("not the owner", async () => {
		const fixture = await readerSummary()
		const out = await setSpaceSummaries(fixture.session, {
			spaceId: fixture.spaceId,
			summaries: [PLAN_SUMMARY],
			none: false,
		})
		expect(codeOf(out)).toBe("sync_not_allowed")
	}, 60_000)

	test("neither, both, or a repeated type", async () => {
		const { session, spaceId } = await ownerSummary()
		for (const input of [
			{ summaries: [] as string[], none: false },
			{ summaries: [PLAN_SUMMARY], none: true },
			{ summaries: [PLAN_SUMMARY, PLAN_SUMMARY], none: false },
		]) {
			const out = await setSpaceSummaries(session, { spaceId, ...input })
			expect(codeOf(out)).toBe("invalid_input")
			if (isAppError(out)) expect(out.body.path).toBe("summary")
		}
	}, 60_000)
})

describe("sync space summaries", () => {
	test("the list is stored in SUMMARY_TYPES order, and switching a type off tombstones its records", async () => {
		const { session, spaceId } = await ownerSummary()
		await writeAll(session, spaceId, [
			{ type: MONTH_SUMMARY, id: "2026-01", field: "month", value: "2026-01" },
			{ type: MONTH_SUMMARY, id: "2026-01", field: "currency", value: "THB" },
			{ type: MONTH_SUMMARY, id: "2026-01", field: "income", value: "0.00" },
			{ type: MONTH_SUMMARY, id: "2026-01", field: "spending", value: "0.00" },
			{ type: MONTH_SUMMARY, id: "2026-01", field: "categories", value: [] },
		])
		const both = must(
			await setSpaceSummaries(session, {
				spaceId,
				summaries: [PLAN_SUMMARY, MONTH_SUMMARY],
				none: false,
			}),
		)
		expect(both).toEqual({ spaceId, summaries: [MONTH_SUMMARY, PLAN_SUMMARY], deleted: 0 })
		const held = liveRecord(session.db, spaceId, "sync.space", "space")
		expect(shareValues(held)?.["summaries"]).toEqual([MONTH_SUMMARY, PLAN_SUMMARY])
		expect(fieldOf(held, "summaries")).toEqual([MONTH_SUMMARY, PLAN_SUMMARY])
		const only = must(
			await setSpaceSummaries(session, { spaceId, summaries: [PLAN_SUMMARY], none: false }),
		)
		expect(only).toEqual({ spaceId, summaries: [PLAN_SUMMARY], deleted: 1 })
		expect(liveRecord(session.db, spaceId, MONTH_SUMMARY, "2026-01")).toBeUndefined()
	}, 60_000)
})
