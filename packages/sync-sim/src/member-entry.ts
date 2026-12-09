import {
	checkDraft,
	type Envelope,
	envelopesHash,
	type JsonObject,
	type LogEntry,
	type LogState,
	signEntry,
	toHex,
	type UnsignedEntry,
} from "@trajectonomics/sync-core"
import { logStateOf } from "./device-log"
import type { Device, DeviceSpace } from "./device-types"
import type { EventOf } from "./events"
import type { Account } from "./identities"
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
 * device signs it with its account's Ed25519 key.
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
	)
	if (missing !== undefined) {
		addFailure(sim, "missing-key", `device ${device.index} space ${space.index} epoch ${missing}`)
		return undefined
	}
	const plan = draft.plan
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
	return { entry: signEntry({ entry: unsigned, ed25519Seed: author.ed25519 }), envelopes }
}

/**
 * The first epoch the device does not hold that authoring needs, as sync-core's `authorEntry`
 * refuses without the keys `heldFor` needs. Only an entry that seals needs keys: one that starts an
 * epoch needs the current epoch, and an `add` with history all every epoch in `1..state.epoch`. Any
 * other entry (a grant, say) needs none, so a device without the newest envelope still authors it.
 */
function missingEpoch(
	space: DeviceSpace,
	state: LogState,
	startsEpoch: boolean,
	addsAll: boolean,
): number | undefined {
	if (!startsEpoch && !addsAll) return undefined
	const first = addsAll ? 1 : state.epoch
	for (let epoch = first; epoch <= state.epoch; epoch++) {
		if (!space.epochs.has(epoch)) return epoch
	}
	return undefined
}

/** The body of an `add`, `set-role` or `rotate`; `remove` and `key-change` are not drawn yet. */
function bodyOf(sim: Sim, event: EventOf<"member">): JsonObject | undefined {
	if (event.op === "rotate") return {}
	if (event.op === "remove" || event.op === "key-change") return undefined
	const target: Account | undefined =
		event.target === undefined ? undefined : sim.world.accounts[event.target]
	if (target === undefined || event.role === undefined) return undefined
	if (event.op === "add") {
		return {
			account_id: target.id,
			public_keys: target.publicKeys,
			role: event.role,
			history: "all",
		}
	}
	return { account_id: target.id, role: event.role }
}
