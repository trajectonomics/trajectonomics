import { expect } from "bun:test"
import {
	type Identity,
	openIdentity,
	type Random,
	type SignedKeyBundle,
	toBase64url,
	verifyKeyBundle,
} from "@trajectonomics/sync-core"
import { apiAt, expectStatus, type Live } from "./test-api"
import { openChange, openSpaceKeys } from "./test-open"
import { changeFor, type LogReply, MARKER, type Plain, type WireChange } from "./test-records"
import type { Space } from "./test-sync"

/** What the two devices share: the relay, the account, the space, device A's keys and draws, and the first record's blind id. */
export type Flow = {
	readonly base: string
	readonly token: string
	readonly account: string
	readonly space: Space
	readonly ark: Uint8Array
	readonly identityA: Identity
	readonly random: Random
	readonly live: Live
	readonly batch: readonly Plain[]
	readonly firstBlindId: Uint8Array
}

/** Device B signs in, verifies its keys, reads the three records, and edits the first one. */
export async function readAndEdit(flow: Flow): Promise<void> {
	const { account, space, ark, random, live } = flow
	const b = apiAt(flow.base, flow.token)
	const me = await b.call<{
		keys: SignedKeyBundle
		spaces: { space_id: string; role: string }[]
	}>("GET", "/v1/me")
	expectStatus(me, 200, "GET /v1/me")
	expect(me.body.spaces).toEqual([{ space_id: space.id, role: "owner" }])
	const identityB = openIdentity({ ark, encryptedIdentity: me.body.keys.encryptedIdentity })
	expect(
		verifyKeyBundle(me.body.keys, {
			trustedSigningKey: identityB.ed25519Public,
			accountId: account,
			lastSeenVersion: 1,
		}),
	).toBe(true)
	const log = await b.call<LogReply>("GET", `/v1/spaces/${space.id}/log`)
	expectStatus(log, 200, "GET the space log")
	const keys = await openSpaceKeys(log.body, identityB, account, space.bytes)
	expect(keys.spaceKey).toEqual(space.spaceKey)
	const pulled = await b.call<{ changes: WireChange[] }>("POST", `/v1/spaces/${space.id}/pull`, {
		cursor: 0,
		limit: 100,
	})
	expectStatus(pulled, 200, "pull by device B")
	const opened = pulled.body.changes.map((change) =>
		openChange({ bytes: space.bytes, ...keys }, change),
	)
	expect(opened.map((record) => record.fields)).toEqual(flow.batch.map((record) => record.fields))

	const signerB = { identity: identityB, account }
	const edit: Plain = { type: "note", id: "n1", fields: { text: `${MARKER} edited by B` } }
	const edited = changeFor(space, signerB, edit, 1, random)
	const pushed = await b.call("POST", `/v1/spaces/${space.id}/push`, { changes: [edited.wire] })
	expectStatus(pushed, 200, "device B's edit")
	expect(JSON.parse(await live.next())).toEqual({ seq: 4 })
}

/** Device A's write against the old version is refused with 409, then its fix, from the current seq, lands. */
export async function fixStale(flow: Flow): Promise<void> {
	const { space, random, identityA, firstBlindId } = flow
	const a = apiAt(flow.base, flow.token)
	const signerA = { identity: identityA, account: flow.account }
	const first = flow.batch[0] as Plain
	const stale = changeFor(space, signerA, first, 0, random)
	const refused = await a.call<{ stale: string[] }>("POST", `/v1/spaces/${space.id}/push`, {
		changes: [stale.wire],
	})
	expect(refused.status).toBe(409)
	expect(refused.body.stale).toEqual([toBase64url(firstBlindId)])

	const current = await a.call<{ changes: WireChange[] }>("POST", `/v1/spaces/${space.id}/pull`, {
		cursor: 0,
		limit: 100,
	})
	expectStatus(current, 200, "pull by device A")
	const seq =
		current.body.changes.find((change) => change.blind_id === refused.body.stale[0])?.seq ?? -1
	const fixed = changeFor(
		space,
		signerA,
		{ type: "note", id: "n1", fields: { text: `${MARKER} A again` } },
		seq,
		random,
	)
	const pushed = await a.call("POST", `/v1/spaces/${space.id}/push`, { changes: [fixed.wire] })
	expectStatus(pushed, 200, "device A's fix")
}
