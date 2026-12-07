import { entryHash, type LogState, type SignedKeyBundle, toHex } from "@trajectonomics/sync-core"
import type { SpaceMeta, StoredChange } from "./ports"
import { add, buildLog, envelopesFor, genesis, SPACE_ID } from "./test-support"

/** Two real entries (genesis and an add), their envelopes, and the state each leaves. */
export const built = buildLog([genesis("ana"), add("ana", "ben", "writer")])
export const [first, second] = built
export const headOf = (n: number): string => toHex(entryHash((built[n] as (typeof built)[0]).entry))

export function stateAt(n: number): LogState {
	return {
		space_id: SPACE_ID,
		owner: "acc-ana",
		epoch: 1,
		n,
		head: headOf(n),
		members: [],
		commitments: [],
		rotationPending: [],
	}
}

export const metaAt = (seq: number, bytes: number): SpaceMeta => ({
	space_id: SPACE_ID,
	generation: "aa".repeat(16),
	seq,
	bytes,
	state: stateAt(0),
	created_at: 1,
})

export const change = (seq: number, blind: string, length = 64, receivedAt = 10): StoredChange => ({
	seq,
	blind_id: blind,
	epoch: 1,
	author: "acc-ben",
	log_head: headOf(0),
	ciphertext: new Uint8Array(length).fill(seq),
	signature: new Uint8Array(64),
	received_at: receivedAt,
})

export const envelopes = envelopesFor(1)

export const bundleStub = (tag = "aa"): SignedKeyBundle => ({
	version: 1,
	suite: 1,
	accountId: "acc-ana",
	publicKeys: { x25519: tag.repeat(32), ed25519: tag.repeat(32) },
	encryptedIdentity: "aa",
	wraps: [],
	signature: tag.repeat(64),
})
