import {
	decryptRecord,
	fromBase64url,
	fromHex,
	type Identity,
	openEnvelope,
	type RecordPlaintext,
} from "@trajectonomics/sync-core"
import type { LogReply, WireChange } from "./test-records"
import type { Space } from "./test-sync"

/** Opens a pulled change with the space's keys, and checks its blind id against its plaintext. */
export function openChange(
	space: Pick<Space, "bytes" | "spaceKey" | "indexKey">,
	change: WireChange,
): RecordPlaintext {
	return decryptRecord({
		spaceKey: space.spaceKey,
		indexKey: space.indexKey,
		spaceId: space.bytes,
		epoch: change.epoch,
		blindId: bytesOf(change.blind_id),
		ciphertext: bytesOf(change.ciphertext),
	})
}

/** Opens the caller's envelope for an epoch, and checks the keys against the commitment its genesis signed. */
export async function openSpaceKeys(
	log: LogReply,
	identity: Identity,
	account: string,
	spaceBytes: Uint8Array,
): Promise<{ readonly spaceKey: Uint8Array; readonly indexKey: Uint8Array }> {
	const envelope = log.envelopes[0]
	const starter = log.entries.find(
		(entry) => entry.key_commit !== undefined && entry.epoch === envelope?.epoch,
	)
	if (envelope === undefined || starter?.key_commit === undefined)
		throw new Error("no envelope for us")
	return openEnvelope({
		recipientPrivateKey: identity.x25519Private,
		recipientId: account,
		spaceId: spaceBytes,
		epoch: envelope.epoch,
		envelope: bytesOf(envelope.sealed),
		expectedCommit: fromHex(starter.key_commit),
	})
}

export function bytesOf(text: string): Uint8Array {
	const bytes = fromBase64url(text)
	if (bytes === undefined) throw new Error("not base64url")
	return bytes
}
