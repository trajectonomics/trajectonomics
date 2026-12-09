import {
	checkDraft,
	type Envelope,
	envelopesHash,
	type JsonObject,
	type LogEntry,
	signEntry,
	toHex,
	type UnsignedEntry,
} from "@trajectonomics/sync-core"
import { keysAtGeneration, signingKeysOf } from "./account-keys"
import { logStateOf } from "./device-log"
import type { Device, DeviceSpace } from "./device-types"
import type { EventOf } from "./events"
import type { Account } from "./identities"
import { missingEpoch } from "./member-missing"
import { envelopesFor, keyCommitHex } from "./member-seal"
import { accountOf, addFailure, type Sim } from "./sim-types"

/** A built membership entry and the envelopes it carries, as the relay's `POST …/log` takes them. */
export type BuiltEntry = {
	readonly entry: LogEntry
	readonly envelopes: readonly Envelope[]
}

/**
 * Builds the next membership entry from a device's own head: sync-core's `checkDraft` plans it (a
 * refused draft is a no-op), a needed epoch the device does not hold is `missing-key` (no entry),
 * the epoch and envelopes follow that plan as `sealAll` shapes them (`member-seal.ts`), and the
 * device signs it with the generation its log head lists for its account.
 */
export function buildMemberEntry(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	event: EventOf<"member">,
): BuiltEntry | undefined {
	const state = logStateOf(sim, space)
	if (state === undefined) return undefined
	const author = accountOf(sim, device)
	const body = bodyOf(sim, event)
	if (body === undefined) return undefined
	const draft = checkDraft(state, { author: author.id, kind: event.op, body })
	if (!draft.ok) return undefined
	const missing = missingEpoch(
		space,
		state,
		draft.plan.startsEpoch,
		event.op === "add" && body["history"] === "all",
		event.op === "key-change",
	)
	if (missing !== undefined) {
		addFailure(sim, "missing-key", `device ${device.index} space ${space.index} epoch ${missing}`)
		return undefined
	}
	const plan = draft.plan
	const signing = signingKeysOf(sim, author, state)
	if (signing === undefined) return undefined
	const epoch = state.epoch + (plan.startsEpoch ? 1 : 0)
	const n = state.n + 1
	const envelopes = envelopesFor(sim, event, space.index, n, state.epoch, epoch, plan)
	const unsigned: UnsignedEntry = {
		space_id: state.space_id,
		n,
		prev_hash: state.head,
		author: author.id,
		kind: event.op,
		body,
		epoch,
		...(plan.startsEpoch ? { key_commit: keyCommitHex(sim, space.index, epoch) } : {}),
		...(plan.envelopes ? { envelopes_hash: toHex(envelopesHash(envelopes)) } : {}),
	}
	return { entry: signEntry({ entry: unsigned, ed25519Seed: signing.ed25519 }), envelopes }
}

/**
 * The body of an entry: a `remove` names its account; a `key-change` names its account and its
 * keys at the event's generation; an `add` carries the target's keys at its newest generation; a
 * `set-role` its account and role; a `rotate` nothing.
 */
function bodyOf(sim: Sim, event: EventOf<"member">): JsonObject | undefined {
	if (event.op === "rotate") return {}
	const target: Account | undefined =
		event.target === undefined ? undefined : sim.world.accounts[event.target]
	if (target === undefined) return undefined
	if (event.op === "remove") return { account_id: target.id }
	if (event.op === "key-change") {
		const generation = event.generation ?? (sim.keyGenerations[target.index] ?? 0) + 1
		return {
			account_id: target.id,
			public_keys: keysAtGeneration(sim.seed, target, generation).publicKeys,
		}
	}
	if (event.role === undefined) return undefined
	if (event.op === "add") {
		const generation = sim.keyGenerations[target.index] ?? 0
		return {
			account_id: target.id,
			public_keys: keysAtGeneration(sim.seed, target, generation).publicKeys,
			role: event.role,
			history: "all",
		}
	}
	return { account_id: target.id, role: event.role }
}
