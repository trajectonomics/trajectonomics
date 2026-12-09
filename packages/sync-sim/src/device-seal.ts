import {
	decryptRecord,
	encryptRecord,
	fromHex,
	type JsonObject,
	type LogState,
	type RecordState,
} from "@trajectonomics/sync-core"
import { signingKeysOf } from "./account-keys"
import { keysFor } from "./device-log"
import type { Device, DeviceSpace, Sealed } from "./device-types"
import type { Account } from "./identities"
import { signMemo } from "./memo"
import { administers, roleIn } from "./roles"
import type { Sim } from "./sim-types"
import { b64 } from "./wire"

/** One record of a push, with the state and content it is sealed from. */
export type Change = {
	readonly device: Device
	readonly space: DeviceSpace
	readonly state: LogState
	readonly account: Account
	readonly key: string
	readonly record: RecordState
	readonly content: string
}

/**
 * The wire form of one change. A record whose content, epoch, log head and cause are unchanged since
 * its last push reuses that sealed form: the signature does not cover `base_seq`, so the bytes stand.
 */
export function encodeChange(sim: Sim, change: Change): Record<string, unknown> {
	const { space, state, account, key } = change
	const cause =
		space.dirty.get(key) === true && administers(roleIn(state, account.id)) ? "restore" : undefined
	const known = space.sealed.get(key)
	const reuse =
		known !== undefined &&
		known.content === change.content &&
		known.epoch === state.epoch &&
		known.logHead === state.head &&
		known.cause === cause
	const sealed = reuse ? known : sealRecord(sim, change, cause)
	space.sealed.set(key, sealed)
	return {
		blind_id: sealed.wire.blind_id,
		base_seq: space.baseSeq.get(key) ?? 0,
		epoch: state.epoch,
		log_head: sealed.wire.log_head,
		ciphertext: sealed.wire.ciphertext,
		signature: sealed.wire.signature,
		...(cause === undefined ? {} : { cause }),
	}
}

/**
 * Encrypts a record, checks the ciphertext decrypts (ADR 0008, decision 6), and signs the change.
 * Its only caller is `startPush`, which already refused an unheld epoch as `missing-key`, so the
 * epoch's keys are held here.
 */
function sealRecord(sim: Sim, change: Change, cause: "restore" | undefined): Sealed {
	const { device, space, state, account, record } = change
	const keys = keysFor(sim, space, state.epoch)!
	const encrypted = encryptRecord({
		spaceKey: keys.spaceKey,
		indexKey: keys.indexKey,
		spaceId: keys.spaceId,
		epoch: state.epoch,
		type: record.type,
		id: record.id,
		fields: record.fields as unknown as JsonObject,
		device: device.id,
		random: sim.nonce,
	})
	decryptRecord({
		...keys,
		epoch: state.epoch,
		blindId: encrypted.blindId,
		ciphertext: encrypted.ciphertext,
	})
	const logHead = fromHex(state.head)
	const signing = signingKeysOf(sim, account, state)
	if (signing === undefined) {
		throw new Error(`device ${device.index} has no signing key generation for space ${space.index}`)
	}
	const signature = signMemo(sim.memo, signing.ed25519, signing.ed25519Public, {
		spaceId: keys.spaceId,
		author: account.id,
		epoch: state.epoch,
		logHead,
		blindId: encrypted.blindId,
		ciphertext: encrypted.ciphertext,
		cause,
	})
	return {
		content: change.content,
		epoch: state.epoch,
		logHead: state.head,
		cause,
		blind: encrypted.blindId,
		ciphertext: encrypted.ciphertext,
		signature,
		wire: {
			blind_id: b64(encrypted.blindId),
			log_head: b64(logHead),
			ciphertext: b64(encrypted.ciphertext),
			signature: b64(signature),
		},
	}
}
