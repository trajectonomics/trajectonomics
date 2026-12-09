import { drawBytes, fromHex, type Random } from "./bytes"
import type { JsonObject } from "./jcs"
import { bodyKeys, bodyText } from "./log-body"
import type { Envelope } from "./log-envelopes"
import type { Kind } from "./log-rules"
import { byAccount, type EpochKeys, heldEpochs, sealTo } from "./log-seal"
import { type LogState, memberOf, type Plan } from "./log-state"

const KEY_BYTES = 32

/** The keys an entry seals with: the current epoch's, and for `add` with history all, every earlier epoch's. */
export type Held = {
	readonly current: EpochKeys
	readonly past: ReadonlyArray<readonly [number, EpochKeys]>
}

/** An entry's envelopes, and the epoch it starts with its keys when it starts one. */
export type Sealed = {
	readonly envelopes: Envelope[]
	readonly newEpoch?: { readonly epoch: number; readonly keys: EpochKeys }
}

/** The keys held for an entry, or `undefined` when the current epoch's keys (or a past epoch's, for `add` with history all) are not held. */
export function heldFor(
	epochKeys: ReadonlyMap<number, EpochKeys>,
	state: LogState,
	adds: boolean,
): Held | undefined {
	const current = epochKeys.get(state.epoch)
	const past = adds ? heldEpochs(epochKeys, state.epoch) : []
	return current === undefined || past === undefined ? undefined : { current, past }
}

/** The envelopes an entry carries, drawn in the order ADR 0010, decision 5 fixes. */
export async function sealAll(input: {
	readonly random: Random
	readonly state: LogState
	readonly plan: Plan
	readonly kind: Kind
	readonly body: JsonObject
	readonly held: Held
	readonly epoch: number
}): Promise<Sealed> {
	const spaceId = fromHex(input.state.space_id)
	if (input.plan.startsEpoch) {
		const keys = {
			spaceKey: drawBytes(input.random, KEY_BYTES),
			indexKey: input.held.current.indexKey,
		}
		const envelopes: Envelope[] = []
		for (const member of byAccount(input.plan.state.members)) {
			const recipient = { accountId: member.account_id, x25519: member.public_keys.x25519 }
			envelopes.push(
				await sealTo({ random: input.random, spaceId, epoch: input.epoch, keys, recipient }),
			)
		}
		return { envelopes, newEpoch: { epoch: input.epoch, keys } }
	}
	if (input.kind === "key-change") {
		// ADR 0012, decision 5: the epochs from the target's fromEpoch to the current one, ascending, to its new key.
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
	if (input.kind !== "add" || input.body["history"] !== "all") return { envelopes: [] }
	const recipient = {
		accountId: bodyText(input.body, "account_id"),
		x25519: bodyKeys(input.body).x25519,
	}
	const envelopes: Envelope[] = []
	for (const [epoch, keys] of input.held.past) {
		envelopes.push(await sealTo({ random: input.random, spaceId, epoch, keys, recipient }))
	}
	return { envelopes }
}
