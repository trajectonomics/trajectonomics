import { describe, expect, test } from "bun:test"
import { authorEntry, fromHex, type LogEntry } from "@trajectonomics/sync-core"
import { cryptoRandom } from "../random"
import type { LogEnvelope } from "../relay/log-calls"
import { pullCycle } from "./cycle"
import { logEnvelopes } from "./invited-epoch.test-support"
import { type Loaded, loadSpace } from "./load"
import { householdWithBob, must } from "./member-fixtures.test-support"
import { relayPack } from "./member-relay.test-support"
import { logParts } from "./member-relay-log.test-support"
import { pushLeaf } from "./push"
import { depsOf, type Session } from "./session"

type Fixture = Awaited<ReturnType<typeof householdWithBob>>

/** Bob leaves the household on the relay, and this device pulls the leave. */
async function bobLeaves(fixture: Fixture): Promise<void> {
	const loaded = must(
		await loadSpace(
			fixture.session.db,
			fixture.spaceId,
			fixture.session.keys,
			depsOf(fixture.session),
		),
	)
	const authored = await authorEntry({
		state: loaded.state.logState,
		author: { accountId: "bob", signingSeed: fixture.bob.ed25519Seed },
		kind: "leave",
		body: {},
		epochKeys: loaded.state.keys,
		random: cryptoRandom,
	})
	if (!authored.ok) throw new Error("the fixture leave was refused")
	const posted = await fixture.session.relay.appendLog(
		fixture.spaceId,
		authored.entry,
		authored.envelopes,
	)
	if (!posted.ok) throw new Error("the fixture leave did not post")
	must(await pullCycle(fixture.session))
}

/** Authors the rival admin's rotate against the head this device holds, and stores it on the fixture relay. */
async function winningRotate(
	session: Session,
	id: string,
	logs: Map<string, LogEntry[]>,
	envelopes: Map<string, LogEnvelope[]>,
): Promise<void> {
	const loaded = must(await loadSpace(session.db, id, session.keys, depsOf(session))) as Loaded
	const winner = await authorEntry({
		state: loaded.state.logState,
		author: { accountId: session.keys.accountId, signingSeed: fromHex(session.keys.ed25519Seed) },
		kind: "rotate",
		body: {},
		epochKeys: loaded.state.keys,
		random: cryptoRandom,
	})
	if (!winner.ok) throw new Error("the winning rotate was refused")
	logs.set(id, [...(logs.get(id) ?? []), winner.entry])
	envelopes.set(id, [
		...(envelopes.get(id) ?? []),
		...logEnvelopes(winner.entry.n, winner.envelopes),
	])
}

describe("the automatic rotate duty", () => {
	test("an owner's push writes one rotate when rotation is pending, and no second one", async () => {
		const pack = relayPack()
		const fixture = await householdWithBob(pack)
		await bobLeaves(fixture)
		const loaded = must(
			await loadSpace(
				fixture.session.db,
				fixture.spaceId,
				fixture.session.keys,
				depsOf(fixture.session),
			),
		)
		expect(loaded.state.logState.rotationPending).toEqual(["bob"])
		const pushed = must(await pushLeaf(fixture.session))
		expect(pushed.duties.rotated).toEqual([{ spaceId: fixture.spaceId, n: 3 }])
		expect(pushed.duties.resigned).toContainEqual(
			expect.objectContaining({ spaceId: fixture.spaceId, entry: 3 }),
		)
		const again = must(await pushLeaf(fixture.session))
		expect(again.duties.rotated).toEqual([])
	}, 60_000)

	test("after a 409 whose winner was another admin's rotate, nothing is written", async () => {
		const logs = new Map<string, LogEntry[]>()
		const envelopes = new Map<string, LogEnvelope[]>()
		const parts = logParts(logs, envelopes)
		let armed = false
		let session: Session | undefined
		const pack = relayPack({
			...parts,
			appendLog: async (id, entry, entryEnvelopes) => {
				if (!armed || entry.kind !== "rotate" || session === undefined) {
					if (parts.appendLog === undefined) throw new Error("the fixture relay cannot append")
					return parts.appendLog(id, entry, entryEnvelopes)
				}
				armed = false
				await winningRotate(session, id, logs, envelopes)
				return {
					ok: false,
					code: "sync_relay_refused",
					status: 409,
					error: "not-head",
					detail: null,
				}
			},
		})
		const fixture: Fixture = await householdWithBob(pack)
		session = fixture.session
		await bobLeaves(fixture)
		armed = true
		const pushed = must(await pushLeaf(fixture.session))
		expect(pushed.duties.rotated).toEqual([])
		const held = logs.get(fixture.spaceId) ?? []
		expect(held.filter((entry) => entry.kind === "rotate")).toHaveLength(1)
	}, 60_000)
})
