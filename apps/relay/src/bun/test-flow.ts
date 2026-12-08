import { expect } from "bun:test"
import { makeAccountRootKey, makeIdentity } from "@trajectonomics/sync-core"
import { counterRandom } from "../core/test-people"
import { apiAt, expectStatus, openLive } from "./test-api"
import { fixStale, readAndEdit } from "./test-flow-second"
import { changeFor, MARKER, type Plain } from "./test-records"
import { bundleFor, createSpace } from "./test-sync"

const ACCOUNT = "local"

const batch: Plain[] = [
	{ type: "note", id: "n1", fields: { text: `${MARKER} first` } },
	{ type: "note", id: "n2", fields: { text: `${MARKER} second` } },
	{ type: "note", id: "n3", fields: { text: `${MARKER} third` } },
]

/**
 * Two devices of one account share an encrypted space on the relay at `base`. Device A creates it
 * and pushes three records, device B reads them and edits one, and A fixes a stale write. Throws on
 * any unexpected answer; returns the first record's ciphertext for the disk check.
 */
export async function runTwoClients(
	base: string,
	token: string,
): Promise<{ readonly firstCiphertext: Uint8Array }> {
	const a = apiAt(base, token)
	const ark = makeAccountRootKey(counterRandom("ark"))
	const identityA = makeIdentity(counterRandom("device A"))
	const random = counterRandom("device A draws")
	const bundle = bundleFor(identityA, ACCOUNT, ark, random)
	expectStatus(await a.call("PUT", "/v1/me/keys", bundle), 200, "PUT /v1/me/keys")
	const space = await createSpace(a, ACCOUNT, identityA, random)
	const signerA = { identity: identityA, account: ACCOUNT }
	const sealed = batch.map((record) => changeFor(space, signerA, record, 0, random))
	const pushed = await a.call<{ seqs: number[] }>("POST", `/v1/spaces/${space.id}/push`, {
		changes: sealed.map((change) => change.wire),
	})
	expectStatus(pushed, 200, "push of three records")
	expect(pushed.body.seqs).toEqual([1, 2, 3])

	const live = await openLive(`${base.replace("http", "ws")}/v1/spaces/${space.id}/live`, token)
	try {
		const flow = {
			base,
			token,
			account: ACCOUNT,
			space,
			ark,
			identityA,
			random,
			live,
			batch,
			firstBlindId: sealed[0]?.blindId ?? new Uint8Array(),
		}
		await readAndEdit(flow)
		await fixStale(flow)
	} finally {
		live.close()
	}
	return { firstCiphertext: sealed[0]?.ciphertext ?? new Uint8Array() }
}
