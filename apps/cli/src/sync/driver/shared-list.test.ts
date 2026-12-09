import { describe, expect, test } from "bun:test"
import {
	authorEntry,
	entryHash,
	type JsonValue,
	makeIdentity,
	replayLog,
	toBase64url,
} from "@trajectonomics/sync-core"
import { must as homeMust, ledgerHome, mustOpen } from "../../store/testing"
import type { Ledger } from "../../store/types"
import { newPersonalSpace } from "../keys/space"
import { cryptoRandom } from "../random"
import { readSpace, writeSpace } from "../store/tables"
import { logEnvelopes } from "./invited-epoch.test-support"
import { must } from "./member-fixtures.test-support"
import { relayPack } from "./member-relay.test-support"
import { PLAN_SUMMARY } from "./plan-summary"
import { pushLeaf } from "./push"
import { liveEdits } from "./revive"
import type { Session } from "./session"
import { GENERATION } from "./session-testing"
import { reply } from "./share-fixtures.test-support"
import { editSpace, liveRecord, publicKeysHexOf, tombstone } from "./shared"
import { sharedOf } from "./shared-list"
import { personalSpaceOf } from "./spaces"
import { startSpace } from "./start-space"
import { device } from "./triggers-shared.test-support"

const TODAY = "2026-01-02"

/** A ledger holding one THB transaction of `minor` from Cash to Food: its net worth is `-minor`. */
function thbLedger(minor: number): Ledger {
	const store = mustOpen(ledgerHome())
	const add = (name: string, type: "asset" | "expense") =>
		homeMust(store.createAccount({ name, type, currency: "THB" })).account.id
	const food = add("Food", "expense")
	const cash = add("Cash", "asset")
	homeMust(
		store.addTransaction({
			date: "2026-01-01",
			postings: [
				{ accountId: food, amount: minor, currency: "THB" },
				{ accountId: cash, amount: -minor, currency: "THB" },
			],
		}),
	)
	const ledger = homeMust(store.ledger())
	store.close()
	return ledger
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
		{ type: "sync.card", id: "inviter", field: "name", value: "Ivy" },
	])
	return { session, pack, spaceId: made.spaceId }
}

async function writeAll(
	session: Session,
	spaceId: string,
	edits: Parameters<typeof editSpace>[2],
): Promise<void> {
	const written = await editSpace(session, spaceId, edits)
	if (written !== undefined)
		throw new Error(`the fixture records did not write: ${written.body.code}`)
}

describe("the plan-summary duty for a non-owner", () => {
	test("a non-owner writes nothing", async () => {
		const fixture = await readerSummary()
		const session: Session = { ...fixture.session, readLedger: () => thbLedger(10000) }
		const pushed = must(await pushLeaf(session))
		expect(pushed.duties.summaries).toEqual([])
		expect(liveRecord(session.db, fixture.spaceId, PLAN_SUMMARY, "plan")).toBeUndefined()
	}, 60_000)
})

describe("sync shared", () => {
	test("it strips deleted, and drops and counts an invalid record", async () => {
		const { session, spaceId } = await readerSummary()
		const values = { as_of: TODAY, currency: "THB", net_worth: "-120.50" }
		const month = (id: string, field: string, value: JsonValue) => ({
			type: "openjot.month-summary",
			id,
			field,
			value,
		})
		await writeAll(session, spaceId, [
			{ type: PLAN_SUMMARY, id: "plan", field: "as_of", value: values.as_of },
			{ type: PLAN_SUMMARY, id: "plan", field: "currency", value: values.currency },
			{ type: PLAN_SUMMARY, id: "plan", field: "net_worth", value: values.net_worth },
			tombstone(PLAN_SUMMARY, "plan"),
			month("2026-02", "month", "2026-02"),
			month("2026-02", "currency", "THB"),
			month("2026-02", "income", "100.00"),
			month("2026-02", "spending", "10.00"),
			month("2026-02", "categories", [["Food", "10.00"]]),
			month("2026-13", "month", "2026-13"),
			month("2026-13", "currency", "THB"),
			month("2026-13", "income", "12.345"),
			month("2026-13", "spending", "0.00"),
			month("2026-13", "categories", []),
		])
		await writeAll(session, spaceId, liveEdits(session.db, spaceId, PLAN_SUMMARY, "plan", values))
		const rows = must(await sharedOf(session))
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({
			spaceId,
			name: "Plan",
			owner: { accountId: "inviter", name: "Ivy" },
			role: "reader",
			invalid: 1,
		})
		expect(rows[0]?.plan).toEqual(values)
		expect(rows[0]?.months).toEqual([
			{
				month: "2026-02",
				currency: "THB",
				income: "100.00",
				spending: "10.00",
				categories: [["Food", "10.00"]],
			},
		])
	}, 60_000)

	test("it leaves out a space its owner deleted", async () => {
		const { session, spaceId } = await readerSummary()
		expect(must(await sharedOf(session))).toHaveLength(1)
		const row = readSpace(session.db, spaceId)
		if (row === null) throw new Error("the fixture space has no row")
		writeSpace(session.db, { ...row, meta: { ...row.meta, deleted: true } })
		expect(must(await sharedOf(session))).toEqual([])
	}, 60_000)
})
