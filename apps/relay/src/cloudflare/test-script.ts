import type { Storage } from "../core/index"
import {
	built,
	bundleStub,
	change,
	headOf,
	metaAt,
	stateAt,
} from "../core/storage-contract-fixtures"
import { person, SPACE_ID } from "../core/test-people"
import { runInviteSteps } from "./test-script-invites"

/** The genesis entry and the add entry: the fixtures' two real entries, with their envelopes. */
const [first, second] = built as [(typeof built)[number], (typeof built)[number]]

/** A JSON-safe copy of a value: byte arrays become number arrays, and `undefined` becomes `null`. */
function plain(value: unknown): unknown {
	const text = JSON.stringify(value ?? null, (_key, inner) =>
		inner instanceof Uint8Array ? Array.from(inner) : inner,
	)
	return JSON.parse(text)
}

const GENERATION = "aa".repeat(16)
const LATER = "cc".repeat(16)
const ANA = person("ana").id
const BEN = person("ben").id

/**
 * One fixed sequence of port calls, covering every `SpaceStore` and `AccountStore` method, returning a
 * transcript of every read. The same script runs over any backend; the Durable Object test compares them.
 */
export function runScript(storage: Storage): unknown {
	const transcript: [string, unknown][] = []
	const note = (label: string, value: unknown) => transcript.push([label, plain(value)])
	const space = storage.space(SPACE_ID)
	const ana = storage.account("acc-ana")
	const ben = storage.account("acc-ben")

	note("spaceIds before", storage.spaceIds())
	note("account before", ana.get())
	note("space meta before", space.meta())

	ana.putBundle(bundleStub(), GENERATION)
	note("account after putBundle", ana.get())
	ana.restored(LATER)
	note("account after restored", ana.get())

	space.create(metaAt(0, 0), first.entry, first.envelopes)
	note("meta after create", space.meta())
	note("log after create", space.logEntries(0, 10))
	note("headN genesis", space.headN(headOf(0)))
	note("headN unknown", space.headN("00".repeat(32)))
	note("envelopes after create", space.envelopesOf(ANA, 0, 10))

	space.appendLog(second.entry, second.envelopes, stateAt(1))
	note("log after append", space.logEntries(0, 10))
	note("log after the first entry", space.logEntries(1, 10))
	note("headN add", space.headN(headOf(1)))
	note("envelopes after append", space.envelopesOf(BEN, 0, 10))

	space.writeChanges([change(1, "blind-a", 64), change(2, "blind-b", 32)], 100)
	note("current blind-a", space.current("blind-a"))
	space.writeChanges([change(3, "blind-a", 16)], 200)
	note("current blind-a replaced", space.current("blind-a"))
	note("changes after 0", space.changesAfter(0, 10))
	note("changes after 2", space.changesAfter(2, 10))
	note("history", space.history(0, 0, 10))
	note("meta after writes", space.meta())

	space.addRate("acc-ben", 5, 2)
	space.addRate("acc-ben", 5, 1)
	space.addRate("acc-ben", 7, 4)
	note("rate from 0", space.rateBuckets("acc-ben", 0))
	note("rate from 6", space.rateBuckets("acc-ben", 6))

	space.prune({ historyBefore: 150, rateBeforeMinute: 6 })
	note("history after prune", space.history(0, 0, 10))
	note("rate after prune", space.rateBuckets("acc-ben", 0))
	note("meta after prune", space.meta())

	space.setGeneration(LATER)
	note("meta after setGeneration", space.meta())

	ana.setMembership(SPACE_ID, "writer")
	ben.setMembership(SPACE_ID, "writer")
	note("ana spaces", ana.spaces())
	ana.setMembership(SPACE_ID, null)
	note("ana spaces after removal", ana.spaces())

	space.dropEnvelopes(BEN)
	note("envelopes after dropEnvelopes", space.envelopesOf(BEN, 0, 10))
	space.dropLog()
	note("log after dropLog", space.logEntries(0, 10))
	note("headN after dropLog", space.headN(headOf(0)))

	runInviteSteps(storage, note)

	space.deleteSpace({ kind: "deleted", at: 300, notice: null })
	note("tombstone", space.tombstone())
	note("meta after deleteSpace", space.meta())
	note("changes after deleteSpace", space.changesAfter(0, 10))
	note("spaceIds", storage.spaceIds())
	note("accountIds", storage.accountIds())
	note("account", ana.get())
	return transcript
}
