import {
	type DeletionNotice,
	type KeyBundle,
	type SignedKeyBundle,
	signChange,
	signDeletionNotice,
	signKeyBundle,
	toBase64url,
} from "@trajectonomics/sync-core"
import { type Built, headBytes } from "./test-log"
import { fixed, person, SPACE_BYTES, seedOf } from "./test-people"

/** One change of a push, signed by `by` (or `signer`) at `logHead`, in the wire form a push sends. */
export type ChangeInput = {
	readonly by: string
	readonly record: string
	readonly baseSeq: number
	readonly epoch: number
	readonly logHead: Uint8Array
	readonly ciphertext?: Uint8Array
	readonly cause?: number | "restore"
	readonly signer?: string
}

export function changeOf(input: ChangeInput): Record<string, unknown> {
	const blindId = fixed(`blind ${input.record}`, 16)
	const ciphertext = input.ciphertext ?? fixed(`ciphertext ${input.record}`, 64)
	const signature = signChange({
		ed25519Seed: seedOf(input.signer ?? input.by),
		spaceId: SPACE_BYTES,
		author: person(input.by).id,
		epoch: input.epoch,
		logHead: input.logHead,
		blindId,
		ciphertext,
		cause: input.cause,
	})
	return {
		blind_id: toBase64url(blindId),
		base_seq: input.baseSeq,
		epoch: input.epoch,
		log_head: toBase64url(input.logHead),
		ciphertext: toBase64url(ciphertext),
		signature: toBase64url(signature),
		...(input.cause === undefined ? {} : { cause: input.cause }),
	}
}

/** A signed key bundle for a person at a version, signed by the key it names. */
export function bundleOf(name: string, version: number, encryptedIdentity = "aa"): SignedKeyBundle {
	const bundle: KeyBundle = {
		version,
		suite: 1,
		accountId: person(name).id,
		publicKeys: person(name).keys,
		encryptedIdentity,
		wraps: [],
	}
	return signKeyBundle({ bundle, ed25519Seed: seedOf(name) })
}

/** The owner's deletion notice over the head `built` ends at. */
export function noticeOf(owner: string, built: Built): DeletionNotice {
	return signDeletionNotice({
		spaceId: SPACE_BYTES,
		logHead: headBytes(built),
		ed25519Seed: seedOf(owner),
	})
}
