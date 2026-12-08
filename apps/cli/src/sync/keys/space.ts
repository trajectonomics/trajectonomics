import {
	drawBytes,
	type Envelope,
	envelopesHash,
	GENESIS_PREV_HASH,
	type Identity,
	keyCommit,
	type LogEntry,
	type Random,
	SPACE_ID_BYTES,
	sealEnvelope,
	signEntry,
	toHex,
} from "@trajectonomics/sync-core"
import { publicKeysOf } from "./account-keys"

/** The keys of a space's first epoch: the space key and the index key, both 32 bytes. */
const KEY_BYTES = 32

/** The first epoch of a space (ADR 0004, decision 2). */
const FIRST_EPOCH = 1

/** A personal space as its creator holds it before anything is sent: its id, its keys, its genesis and its envelopes. */
export type PersonalSpace = {
	/** The space id as 32 lowercase hex digits. */
	readonly spaceId: string
	readonly spaceKey: Uint8Array
	readonly indexKey: Uint8Array
	/** The signed genesis entry that starts the space, at epoch 1 (ADR 0004). */
	readonly genesis: LogEntry
	/** This account's sealed envelope for epoch 1. */
	readonly envelopes: readonly Envelope[]
}

/**
 * Makes the personal space of an account, built as the relay's own tests build one, with no network:
 * a random space id, the epoch-1 keys, the key commitment and the envelope sealed to the account's
 * identity key, and the genesis entry the account signs. The caller sends it with `createSpace`.
 */
export async function newPersonalSpace(input: {
	readonly accountId: string
	readonly identity: Identity
	readonly random: Random
}): Promise<PersonalSpace> {
	const { accountId, identity, random } = input
	const spaceId = drawBytes(random, SPACE_ID_BYTES)
	const spaceKey = drawBytes(random, KEY_BYTES)
	const indexKey = drawBytes(random, KEY_BYTES)
	const commit = keyCommit({ spaceId, epoch: FIRST_EPOCH, spaceKey, indexKey })
	const sealed = await sealEnvelope({
		recipientPublicKey: identity.x25519Public,
		recipientId: accountId,
		spaceId,
		epoch: FIRST_EPOCH,
		spaceKey,
		indexKey,
		random,
	})
	const envelopes: Envelope[] = [{ recipient: accountId, epoch: FIRST_EPOCH, sealed }]
	const genesis = signEntry({
		entry: {
			space_id: toHex(spaceId),
			n: 0,
			prev_hash: GENESIS_PREV_HASH,
			author: accountId,
			kind: "genesis",
			body: { account_id: accountId, public_keys: publicKeysOf(identity) },
			epoch: FIRST_EPOCH,
			key_commit: toHex(commit),
			envelopes_hash: toHex(envelopesHash(envelopes)),
		},
		ed25519Seed: identity.ed25519Seed,
	})
	return { spaceId: toHex(spaceId), spaceKey, indexKey, genesis, envelopes }
}
