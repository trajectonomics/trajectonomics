import {
	drawBytes,
	type Envelope,
	envelopesHash,
	GENESIS_PREV_HASH,
	type Identity,
	type KeyBundle,
	keyCommit,
	type LogEntry,
	type Random,
	type SignedKeyBundle,
	sealEnvelope,
	sealIdentity,
	signEntry,
	signKeyBundle,
	toBase64url,
	toHex,
} from "@trajectonomics/sync-core"
import type { Api } from "./test-api"

/** A space as its creator holds it: its ids, its keys, and the genesis that starts it. */
export type Space = {
	readonly id: string
	readonly bytes: Uint8Array
	readonly spaceKey: Uint8Array
	readonly indexKey: Uint8Array
	readonly genesis: LogEntry
}

export const publicKeysOf = (identity: Identity) => ({
	x25519: toHex(identity.x25519Public),
	ed25519: toHex(identity.ed25519Public),
})

/** The account's signed key bundle, with the identity sealed under the account root key `ark`. */
export function bundleFor(
	identity: Identity,
	account: string,
	ark: Uint8Array,
	random: Random,
): SignedKeyBundle {
	const bundle: KeyBundle = {
		version: 1,
		suite: 1,
		accountId: account,
		publicKeys: publicKeysOf(identity),
		encryptedIdentity: sealIdentity({ ark, identity, random }),
		wraps: [],
	}
	return signKeyBundle({ bundle, ed25519Seed: identity.ed25519Seed })
}

/** Creates a space whose genesis the caller signs, and seals epoch 1's keys to the caller. */
export async function createSpace(
	api: Api,
	account: string,
	identity: Identity,
	random: Random,
): Promise<Space> {
	const bytes = drawBytes(random, 16)
	const spaceKey = drawBytes(random, 32)
	const indexKey = drawBytes(random, 32)
	const commit = keyCommit({ spaceId: bytes, epoch: 1, spaceKey, indexKey })
	const sealed = await sealEnvelope({
		recipientPublicKey: identity.x25519Public,
		recipientId: account,
		spaceId: bytes,
		epoch: 1,
		spaceKey,
		indexKey,
		random,
	})
	const envelopes: Envelope[] = [{ recipient: account, epoch: 1, sealed }]
	const genesis = signEntry({
		entry: {
			space_id: toHex(bytes),
			n: 0,
			prev_hash: GENESIS_PREV_HASH,
			author: account,
			kind: "genesis",
			body: { account_id: account, public_keys: publicKeysOf(identity) },
			epoch: 1,
			key_commit: toHex(commit),
			envelopes_hash: toHex(envelopesHash(envelopes)),
		},
		ed25519Seed: identity.ed25519Seed,
	})
	const reply = await api.call("POST", "/v1/spaces", {
		entry: genesis,
		envelopes: wireEnvelopes(envelopes),
	})
	if (reply.status !== 201) throw new Error(`create answered ${reply.status}`)
	return { id: toHex(bytes), bytes, spaceKey, indexKey, genesis }
}

export function wireEnvelopes(envelopes: readonly Envelope[]) {
	return envelopes.map((envelope) => ({
		recipient: envelope.recipient,
		epoch: envelope.epoch,
		sealed: toBase64url(envelope.sealed),
	}))
}
