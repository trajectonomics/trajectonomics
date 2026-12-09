import { fromHex, type Random } from "./bytes"
import { sealEnvelope } from "./envelope"
import type { Envelope } from "./log-envelopes"
import type { Member } from "./log-state"
import { compareUtf8 } from "./order"

/** The keys one epoch uses: its space key, and the index key the space keeps for its life (ADR 0003). */
export type EpochKeys = { readonly spaceKey: Uint8Array; readonly indexKey: Uint8Array }

/** A recipient of an envelope: its account id and its X25519 public key as lowercase hex. */
export type Recipient = { readonly accountId: string; readonly x25519: string }

/** Seals one epoch's keys to a recipient: one envelope, drawing the 32 bytes HPKE needs (ADR 0003, decision 3). */
export async function sealTo(input: {
	readonly random: Random
	readonly spaceId: Uint8Array
	readonly epoch: number
	readonly keys: EpochKeys
	readonly recipient: Recipient
}): Promise<Envelope> {
	const sealed = await sealEnvelope({
		recipientPublicKey: fromHex(input.recipient.x25519),
		recipientId: input.recipient.accountId,
		spaceId: input.spaceId,
		epoch: input.epoch,
		spaceKey: input.keys.spaceKey,
		indexKey: input.keys.indexKey,
		random: input.random,
	})
	return { recipient: input.recipient.accountId, epoch: input.epoch, sealed }
}

/** The members in UTF-8 order of account id, which is the order the envelopes are drawn in (ADR 0010, decision 5). */
export function byAccount(members: readonly Member[]): Member[] {
	return [...members].sort((a, b) => compareUtf8(a.account_id, b.account_id))
}

/** The epochs `1..last` with their keys, in ascending order, or `undefined` when one of them is not held. */
export function heldEpochs(
	held: ReadonlyMap<number, EpochKeys>,
	last: number,
): Array<readonly [number, EpochKeys]> | undefined {
	const out: Array<readonly [number, EpochKeys]> = []
	for (let epoch = 1; epoch <= last; epoch++) {
		const keys = held.get(epoch)
		if (keys === undefined) return undefined
		out.push([epoch, keys])
	}
	return out
}
