import {
	applyEntry,
	authorEntry,
	type Envelope,
	envelopesHash,
	GENESIS_PREV_HASH,
	type Identity,
	keyCommit,
	type LogEntry,
	type LogState,
	makeIdentity,
	type Random,
	replayLog,
	sealEnvelope,
	signEntry,
	toHex,
} from "@trajectonomics/sync-core"

/** A test owner's space: its keys, genesis entry, and the replayed log state after genesis. */
export type OwnerSpace = {
	readonly spaceId: string
	readonly ownerId: string
	readonly owner: Identity
	readonly spaceKey: Uint8Array
	readonly indexKey: Uint8Array
	readonly genesis: LogEntry
	readonly state: LogState
	readonly genesisEnvelopes: readonly Envelope[]
}

/** Builds a one-member space with a fresh owner, exactly as a device's first sync writes it. */
export async function makeOwnerSpace(random: Random, ownerId = "acc-owner"): Promise<OwnerSpace> {
	const owner = makeIdentity(random)
	const spaceId = toHex(random(16))
	const spaceKey = random(32)
	const indexKey = random(32)
	const spaceIdBytes = Uint8Array.from(Buffer.from(spaceId, "hex"))
	const envelope = await sealEnvelope({
		recipientPublicKey: owner.x25519Public,
		recipientId: ownerId,
		spaceId: spaceIdBytes,
		epoch: 1,
		spaceKey,
		indexKey,
		random,
	})
	const envelopes: Envelope[] = [{ recipient: ownerId, epoch: 1, sealed: envelope }]
	const entry = signEntry({
		ed25519Seed: owner.ed25519Seed,
		entry: {
			space_id: spaceId,
			n: 0,
			prev_hash: GENESIS_PREV_HASH,
			author: ownerId,
			kind: "genesis",
			body: {
				account_id: ownerId,
				public_keys: { x25519: toHex(owner.x25519Public), ed25519: toHex(owner.ed25519Public) },
			},
			epoch: 1,
			key_commit: toHex(keyCommit({ spaceId: spaceIdBytes, epoch: 1, spaceKey, indexKey })),
			envelopes_hash: toHex(envelopesHash(envelopes)),
		},
	})
	const replayed = replayLog([entry], { spaceId })
	if (!replayed.ok) throw new Error(`genesis replay failed: ${replayed.problem}`)
	return {
		spaceId,
		ownerId,
		owner,
		spaceKey,
		indexKey,
		genesis: entry,
		state: replayed.state,
		genesisEnvelopes: envelopes,
	}
}

/** The owner's `add` entry admitting a reader with full history, and the state after it. */
export async function admitReader(
	space: OwnerSpace,
	random: Random,
	reader: { readonly accountId: string; readonly x25519: string; readonly ed25519: string },
): Promise<{
	readonly entry: LogEntry
	readonly envelopes: readonly Envelope[]
	readonly state: LogState
}> {
	const authored = await authorEntry({
		state: space.state,
		author: { accountId: space.ownerId, signingSeed: space.owner.ed25519Seed },
		kind: "add",
		body: {
			account_id: reader.accountId,
			public_keys: { x25519: reader.x25519, ed25519: reader.ed25519 },
			role: "reader",
			history: "all",
		},
		epochKeys: new Map([[1, { spaceKey: space.spaceKey, indexKey: space.indexKey }]]),
		random,
	})
	if (!authored.ok) throw new Error(`admit refused: ${authored.problem}`)
	const step = applyEntry(space.state, authored.entry, space.spaceId)
	if (!step.ok) throw new Error(`admit replay failed: ${step.problem}`)
	return { entry: authored.entry, envelopes: authored.envelopes, state: step.state }
}
