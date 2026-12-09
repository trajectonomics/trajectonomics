import {
	concat,
	type Envelope,
	envelopesHash,
	fromHex,
	GENESIS_PREV_HASH,
	keyCommit,
	type LogEntry,
	type Random,
	sealEnvelope,
	signEntry,
	toHex,
} from "../../src/index"
import { fixed } from "./helpers"
import { accountOf, keysBody, publicKeysOf, seedOf } from "./log-people"

export const SPACE = toHex(fixed("author space id", 16))
export const INDEX_KEY = fixed("author index key", 32)

export const spaceKeyOf = (epoch: number): Uint8Array => fixed(`author space key ${epoch}`, 32)

/** The keys of epoch `epoch`, as the author holds them. */
export const keysOf = (epoch: number) => ({ spaceKey: spaceKeyOf(epoch), indexKey: INDEX_KEY })

/** The epochs `1..last` as `{epoch, spaceKey, indexKey}` rows, which is how a case gives an author its keys. */
export const rowsOf = (
	epochs: readonly number[],
): Array<{ epoch: number; spaceKey: string; indexKey: string }> =>
	epochs.map((epoch) => ({
		epoch,
		spaceKey: toHex(spaceKeyOf(epoch)),
		indexKey: toHex(INDEX_KEY),
	}))

/** A random source that records what it hands out, so a case can carry the exact bytes its entry draws. */
export function drawingRandom(label: string): {
	readonly random: Random
	readonly drawn: () => string
} {
	const chunks: Uint8Array[] = []
	let call = 0
	return {
		random: (length: number): Uint8Array => {
			const bytes = fixed(`${label} draw ${call}`, length)
			call += 1
			chunks.push(bytes)
			return bytes
		},
		drawn: () => toHex(concat(...chunks)),
	}
}

/** The genesis entry, signed by hand, since `authorEntry` writes every kind but genesis (ADR 0004, decision 2). */
export async function genesisEntry(): Promise<LogEntry> {
	const recipient = accountOf("ana")
	const sealed = await sealEnvelope({
		recipientPublicKey: fromHex(publicKeysOf("ana").x25519),
		recipientId: recipient,
		spaceId: fromHex(SPACE),
		epoch: 1,
		spaceKey: spaceKeyOf(1),
		indexKey: INDEX_KEY,
		random: drawingRandom("genesis").random,
	})
	const envelopes: Envelope[] = [{ recipient, epoch: 1, sealed }]
	const commit = keyCommit({ spaceId: fromHex(SPACE), epoch: 1, ...keysOf(1) })
	return signEntry({
		entry: {
			space_id: SPACE,
			n: 0,
			prev_hash: GENESIS_PREV_HASH,
			author: recipient,
			kind: "genesis",
			body: keysBody("ana"),
			epoch: 1,
			key_commit: toHex(commit),
			envelopes_hash: toHex(envelopesHash(envelopes)),
		},
		ed25519Seed: seedOf("ana"),
	})
}
