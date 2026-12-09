import {
	encryptRecord,
	fromHex,
	type JsonObject,
	type LogState,
	type RecordState,
} from "@trajectonomics/sync-core"
import { signingKeysOf } from "./account-keys"
import { keysFor } from "./device-log"
import type { Device, DeviceSpace } from "./device-types"
import type { Account } from "./identities"
import { signMemo } from "./memo"
import type { Sim } from "./sim-types"
import { b64 } from "./wire"

/** One candidate row, as a scan page holds it: its record exactly as stored, and the `seq` it stands at. */
export type Candidate = {
	readonly seq: number
	readonly record: RecordState
}

/**
 * One re-signed change in the wire's form: the candidate record exactly as it stood (the same
 * fields and clocks, no merge), encrypted at the device's current epoch, signed at its current
 * log head with the generation its head lists for its account, `base_seq` the row's `seq` and
 * `cause` the entry that calls for the re-sign. The sealed cache is not used.
 */
export function encodeResignChange(
	sim: Sim,
	device: Device,
	space: DeviceSpace,
	state: LogState,
	account: Account,
	candidate: Candidate,
	entry: number,
): Record<string, unknown> {
	const keys = keysFor(sim, space, state.epoch)
	if (keys === undefined) throw new Error(`space ${space.index} epoch ${state.epoch} is not held`)
	const signing = signingKeysOf(sim, account, state)
	if (signing === undefined) {
		throw new Error(`device ${device.index} has no signing key generation for space ${space.index}`)
	}
	const encrypted = encryptRecord({
		spaceKey: keys.spaceKey,
		indexKey: keys.indexKey,
		spaceId: keys.spaceId,
		epoch: state.epoch,
		type: candidate.record.type,
		id: candidate.record.id,
		fields: candidate.record.fields as unknown as JsonObject,
		device: device.id,
		random: sim.nonce,
	})
	const logHead = fromHex(state.head)
	const signature = signMemo(sim.memo, signing.ed25519, signing.ed25519Public, {
		spaceId: keys.spaceId,
		author: account.id,
		epoch: state.epoch,
		logHead,
		blindId: encrypted.blindId,
		ciphertext: encrypted.ciphertext,
		cause: entry,
	})
	return {
		blind_id: b64(encrypted.blindId),
		base_seq: candidate.seq,
		epoch: state.epoch,
		log_head: b64(logHead),
		ciphertext: b64(encrypted.ciphertext),
		signature: b64(signature),
		cause: entry,
	}
}
