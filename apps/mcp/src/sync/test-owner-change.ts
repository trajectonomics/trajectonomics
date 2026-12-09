import {
	encryptRecord,
	entryHash,
	type PulledChange,
	type Random,
	signChange,
} from "@trajectonomics/sync-core"
import type { OwnerSpace } from "./test-owner"

/** One signed, encrypted change as the relay stores it, without a seq yet. */
export function makeChange(
	space: OwnerSpace,
	random: Random,
	type: string,
	id: string,
	fields: Record<string, unknown>,
): Omit<PulledChange, "seq"> {
	const encrypted = encryptRecord({
		spaceKey: space.spaceKey,
		indexKey: space.indexKey,
		spaceId: Uint8Array.from(Buffer.from(space.spaceId, "hex")),
		epoch: 1,
		type,
		id,
		fields: fields as never,
		device: "test-device",
		random,
	})
	const logHead = entryHash(space.genesis)
	const signature = signChange({
		ed25519Seed: space.owner.ed25519Seed,
		spaceId: Uint8Array.from(Buffer.from(space.spaceId, "hex")),
		author: space.ownerId,
		epoch: 1,
		logHead,
		blindId: encrypted.blindId,
		ciphertext: encrypted.ciphertext,
		cause: undefined,
	})
	return {
		blind_id: encrypted.blindId,
		epoch: 1,
		author: space.ownerId,
		log_head: logHead,
		ciphertext: encrypted.ciphertext,
		signature,
	}
}
