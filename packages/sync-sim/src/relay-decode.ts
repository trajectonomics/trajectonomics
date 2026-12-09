import type { StoredChange } from "@trajectonomics/relay/core"
import { decryptRecord, type FieldValue, type RecordState } from "@trajectonomics/sync-core"
import { unb64 } from "./wire"
import type { World } from "./world"

/** The plain record a stored change holds, decrypted with the keys the oracle and the checker may use (ADR 0008). */
export function decodeChange(world: World, space: number, change: StoredChange): RecordState {
	const ring = world.keyring
	const plain = decryptRecord({
		spaceKey: ring.spaceKey(space, change.epoch),
		indexKey: ring.indexKey(space),
		spaceId: ring.spaceId(space),
		epoch: change.epoch,
		blindId: unb64(change.blind_id),
		ciphertext: change.ciphertext,
	})
	return {
		type: plain.type,
		id: plain.id,
		fields: plain.fields as unknown as Record<string, FieldValue>,
	}
}
