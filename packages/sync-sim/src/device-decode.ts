import {
	type Clock,
	checkChange,
	currentKeyOf,
	decryptRecord,
	type FieldValue,
	type LogState,
	type PulledChange,
	type RecordState,
	receive,
	toHex,
} from "@trajectonomics/sync-core"
import { type Device, type DeviceSpace, keyOf, nowOf } from "./device"

/** A change whose signature verified and whose record decrypted, its clocks not yet checked. */
export type Decoded = {
	readonly change: PulledChange
	readonly key: string
	readonly incoming: RecordState
}

import { keysFor } from "./device-log"
import { type ChangeFields, verifyMemo } from "./memo"
import { addFailure, type Sim } from "./sim-types"

/**
 * The first checks on a pulled change (ADR 0004, ADR 0002): its signature verifies under its author's
 * current key, and its author writes at the device's head. A change that fails waits, and is kept
 * out of the record. The signature and the decryption are not repeated for a retried change.
 */
export function decodeOne(
	sim: Sim,
	space: DeviceSpace,
	state: LogState,
	change: PulledChange,
): Decoded | undefined {
	// A waiting change is superseded by any pulled change at a higher `seq` for the same blind id,
	// whatever that change's fate: the older one is dropped before this one is judged.
	const waiting = space.waiting.get(toHex(change.blind_id))
	if (waiting !== undefined && waiting.seq < change.seq)
		space.waiting.delete(toHex(change.blind_id))
	const fields: ChangeFields = {
		spaceId: sim.world.keyring.spaceId(space.index),
		author: change.author,
		epoch: change.epoch,
		logHead: change.log_head,
		blindId: change.blind_id,
		ciphertext: change.ciphertext,
		cause: change.cause,
	}
	const publicKey = currentKeyOf(state, change.author)
	const verified =
		publicKey !== undefined && verifyMemo(sim.memo, publicKey, change.signature, fields)
	const validity = checkChange(
		{ author: change.author, logHead: toHex(change.log_head), verified },
		state,
		[state.head],
	)
	if (!validity.valid) {
		space.waiting.set(toHex(change.blind_id), change)
		return undefined
	}
	const keys = keysFor(sim, space, change.epoch)
	if (keys === undefined) {
		addFailure(
			sim,
			"missing-key",
			`space ${space.index} epoch ${change.epoch} author ${change.author}`,
		)
		space.waiting.set(toHex(change.blind_id), change)
		return undefined
	}
	const plain = decryptRecord({
		...keys,
		epoch: change.epoch,
		blindId: change.blind_id,
		ciphertext: change.ciphertext,
	})
	const incoming: RecordState = {
		type: plain.type,
		id: plain.id,
		fields: plain.fields as unknown as Record<string, FieldValue>,
	}
	return { change, key: keyOf(plain.type, plain.id), incoming }
}

/**
 * The clock check (ADR 0006): every field clock must be within a day of the device. A change that
 * passes moves the device's clock to the greatest of them. A change that does not is quarantined, to be
 * retried, and the device's clock moves nothing.
 */
export function clockOne(
	device: Device,
	space: DeviceSpace,
	decoded: Decoded,
	tick: number,
): Clock | undefined {
	let local = device.clock
	for (const field of Object.values(decoded.incoming.fields)) {
		const result = receive(local, field[1], nowOf(device, tick))
		if (!result.accepted) {
			space.quarantine.push(decoded)
			device.quarantines += 1
			return undefined
		}
		local = result.local
	}
	return local
}
