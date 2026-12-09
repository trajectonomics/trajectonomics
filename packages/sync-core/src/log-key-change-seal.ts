import type { Random } from "./bytes"
import type { JsonObject } from "./jcs"
import type { Held, Sealed } from "./log-author-seal"
import { bodyText } from "./log-body"
import type { Envelope } from "./log-envelopes"
import { type EpochKeys, sealTo } from "./log-seal"
import { type LogState, memberOf } from "./log-state"

/** The epochs a key-change re-seals: from the target's fromEpoch to the current one, the ones held (`keyChangeHeld`). */
export function keyChangeHeld(
	epochKeys: ReadonlyMap<number, EpochKeys>,
	state: LogState,
	target: string,
): Held | undefined {
	const member = memberOf(state, target)
	const current = epochKeys.get(state.epoch)
	if (member === undefined || current === undefined) return undefined
	const past: Array<readonly [number, EpochKeys]> = []
	for (let epoch = member.fromEpoch; epoch < state.epoch; epoch++) {
		const keys = epochKeys.get(epoch)
		if (keys !== undefined) past.push([epoch, keys])
	}
	return { current, past }
}

/**
 * A key-change's envelopes (ADR 0012, decision 5): each re-sealed epoch, ascending, to the target's new
 * X25519 key. The plan's state holds the new keys.
 */
export async function sealRotated(input: KeySealInput, spaceId: Uint8Array): Promise<Sealed> {
	const target = memberOf(input.plan.state, bodyText(input.body, "account_id"))
	if (target === undefined) throw new Error("a key-change names a member of its plan's state")
	const recipient = { accountId: target.account_id, x25519: target.public_keys.x25519 }
	const epochs: Array<readonly [number, EpochKeys]> = [
		...input.held.past,
		[input.epoch, input.held.current],
	]
	const envelopes: Envelope[] = []
	for (const [epoch, keys] of epochs) {
		envelopes.push(await sealTo({ random: input.random, spaceId, epoch, keys, recipient }))
	}
	return { envelopes }
}

/** What a key-change seal reads: the plan's state, the body, the held keys, and the epoch it re-seals up to. */
export type KeySealInput = {
	readonly random: Random
	readonly plan: { readonly state: LogState }
	readonly body: JsonObject
	readonly held: Held
	readonly epoch: number
}
