import { canonicalize, type JsonValue, type RecordState } from "@trajectonomics/sync-core"
import { logStateOf } from "./device-log"
import { encodeChange } from "./device-seal"
import { signerOf } from "./device-signer"
import type { Device, DeviceSpace, Outstanding } from "./device-types"
import { send } from "./network"
import type { Reply } from "./relay"
import { administers, roleIn, writes } from "./roles"
import { accountOf, type Sim } from "./sim-types"
import { encodeWire } from "./wire"

/**
 * Sends one push of every dirty record (ADR 0002, decision 3). Each record is encrypted at the
 * device's epoch, signed at its log head with its current key, and carries the `base_seq` it was based
 * on. A record a denied pull left behind carries `cause: restore` only while the pusher is an owner or
 * admin at its head: a writer whose role was demoted pushes it without a cause (ADR 0002, decision 4).
 */
export function startPush(sim: Sim, device: Device, space: DeviceSpace, tick: number): void {
	if (space.dirty.size === 0) return
	const state = logStateOf(sim, space)
	const account = accountOf(sim, device)
	const signer = state === undefined ? undefined : signerOf(sim, device, state)
	if (state === undefined || signer === undefined || !writes(roleIn(state, account.id))) return
	const keys = [...space.dirty.keys()].sort()
	const snapshot = new Map<string, string>()
	const changes: Record<string, unknown>[] = []
	const restorer = administers(roleIn(state, account.id))
	for (const key of keys) {
		const record = space.records.get(key) as RecordState
		const content = canonicalize(record.fields as unknown as JsonValue)
		snapshot.set(key, content)
		const wire = encodeChange(sim, {
			device,
			space,
			state,
			signer,
			key,
			record,
			content,
			cause: restorer && space.dirty.get(key) === true ? "restore" : undefined,
			baseSeq: space.baseSeq.get(key) ?? 0,
			cached: true,
		})
		if (wire === undefined) return
		changes.push(wire)
	}
	const id = `${device.index}.${device.sequence}`
	device.sequence += 1
	device.outstanding = {
		id,
		op: "push",
		space: space.index,
		sent: tick,
		keys,
		snapshot,
		epoch: sim.epoch,
	}
	const body = { id, op: "push", space: space.index, author: account.id, push: { changes } }
	send(sim.net, tick, device.index, "up", encodeWire(body))
}

/**
 * The answer to a push. A 200 sets each record's base to the `seq` the relay gave it, and clears the
 * dirty flag of a record that did not change since it was sent. A refusal (409 with the stale ids, or a
 * 400 or 403 for the epoch, the role, the membership or a signature) drops the device's clean pull, so
 * it pulls before it pushes again.
 */
export function finishPush(
	sim: Sim,
	space: DeviceSpace,
	outstanding: Outstanding,
	reply: Reply,
): void {
	const seqs = (reply.body as { readonly seqs?: readonly number[] }).seqs
	if (reply.status !== 200 || seqs === undefined) {
		if (reply.status === 409 || reply.status === 400 || reply.status === 403) {
			space.cleanEpoch = undefined
			return
		}
		throw new Error(`push refused with ${reply.status}: ${JSON.stringify(reply.body)}`)
	}
	sim.epoch += 1
	outstanding.keys.forEach((key, index) => {
		space.baseSeq.set(key, seqs[index] as number)
		const record = space.records.get(key)
		const now =
			record === undefined ? undefined : canonicalize(record.fields as unknown as JsonValue)
		if (now !== undefined && now === outstanding.snapshot.get(key)) space.dirty.delete(key)
	})
}
