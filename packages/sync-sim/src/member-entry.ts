import {
	type Envelope,
	envelopesHash,
	type JsonObject,
	keyCommit,
	type LogEntry,
	type LogState,
	type Role,
	SEALED_BYTES,
	signEntry,
	toHex,
	type UnsignedEntry,
} from "@trajectonomics/sync-core"
import { SALT } from "./constants"
import type { EventOf } from "./events"
import type { Device, DeviceSpace } from "./device-types"
import type { Signer } from "./device-signer"
import { bytesFrom, mix, seeded } from "./random"
import { accountOf, type Sim } from "./sim-types"

/** A membership entry, signed, with the envelopes that travel with it (ADR 0004, decision 2). */
export type Built = { readonly entry: LogEntry; readonly envelopes: readonly Envelope[] }

const RANK: Record<Role, number> = { owner: 3, admin: 2, writer: 1, reader: 0, emergency: -1 }

/** As sync-core's `takesRightAway`: a move down the order, or to or from `emergency`, starts an epoch (ADR 0004). */
function takesRightAway(from: Role | undefined, to: Role): boolean {
	if (from === undefined || from === to) return false
	if (from === "emergency" || to === "emergency") return true
	return RANK[to] < RANK[from]
}

/**
 * The entry an owner-account device writes for one membership event, built from the device's own log head
 * (ADR 0004, decision 2): it chains to the head, starts an epoch exactly when the kind does, and commits to
 * that epoch's key. It carries envelopes for the members after it, as the kind requires. Its signature is
 * the writer's, under the signing key its log lists. The relay refuses an entry the log does not allow.
 */
export function membershipEntry(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	state: LogState,
	signer: Signer,
	event: EventOf<"member">,
): Built | undefined {
	const op = event.op
	const target = event.target === undefined ? undefined : sim.world.accounts[event.target]
	if (op !== "rotate" && (target === undefined || event.target === undefined)) return undefined
	const targetId = target?.id ?? ""
	const role = state.members.find((member) => member.account_id === targetId)?.role
	const body = bodyOf(sim, event, targetId)
	if (body === undefined) return undefined
	const startsEpoch =
		op === "remove" ||
		op === "rotate" ||
		(op === "set-role" && event.role !== undefined && takesRightAway(role, event.role))
	const epoch = state.epoch + (startsEpoch ? 1 : 0)
	const envelopeKinds = op !== "set-role" || startsEpoch
	const recipients = recipientsOf(state, op, targetId)
	const envelopes = envelopeKinds
		? recipients.map((recipient) => ({
				recipient,
				epoch,
				sealed: sealedOf(sim, space.index, state.n + 1, recipient),
			}))
		: []
	const ring = sim.world.keyring
	const spaceId = ring.spaceId(space.index)
	const unsigned: UnsignedEntry = {
		space_id: toHex(spaceId),
		n: state.n + 1,
		prev_hash: state.head,
		author: accountOf(sim, device).id,
		kind: op,
		body,
		epoch,
		...(startsEpoch
			? {
					key_commit: toHex(
						keyCommit({
							spaceId,
							epoch,
							spaceKey: ring.spaceKey(space.index, epoch),
							indexKey: ring.indexKey(space.index),
						}),
					),
				}
			: {}),
		...(envelopeKinds ? { envelopes_hash: toHex(envelopesHash(envelopes)) } : {}),
	}
	return { entry: signEntry({ entry: unsigned, ed25519Seed: signer.seed }), envelopes }
}

/** The body each kind carries, with the keys a target holds at the generation the event names (ADR 0004). */
function bodyOf(
	sim: Sim,
	event: EventOf<"member">,
	targetId: string,
): JsonObject | undefined {
	const ring = sim.world.keyring
	const index = event.target ?? 0
	const generation = event.generation ?? 0
	const keys = ring.account(index, generation).publicKeys
	switch (event.op) {
		case "add":
			if (event.role === undefined) return undefined
			return { account_id: targetId, public_keys: keys, role: event.role, history: "all" }
		case "remove":
			return { account_id: targetId }
		case "set-role":
			if (event.role === undefined) return undefined
			return { account_id: targetId, role: event.role }
		case "rotate":
			return {}
		case "key-change":
			return { account_id: targetId, public_keys: keys }
	}
}

/** The members who receive an envelope: those after the entry (a removed member gets none, an added one gets one). */
function recipientsOf(state: LogState, op: string, targetId: string): string[] {
	const ids = state.members.map((member) => member.account_id)
	if (op === "remove") return ids.filter((id) => id !== targetId)
	if (op === "add" && targetId !== "") return [...ids, targetId]
	return ids
}

/** Model envelope bytes, drawn from the seed, the space, the entry and the recipient (ADR 0003, decision 3). */
function sealedOf(sim: Sim, space: number, n: number, recipient: string): Uint8Array {
	const index = sim.world.accounts.find((account) => account.id === recipient)?.index ?? 0
	return bytesFrom(seeded(mix(sim.seed, SALT.member, space, n, index)), SEALED_BYTES)
}
