import {
	currentKeyOf,
	decryptRecord,
	fromHex,
	type PulledChange,
	type RecordPlaintext,
	toHex,
	checkChange as validityOf,
	verifyChange,
} from "@trajectonomics/sync-core"
import { codeOf } from "./keys"
import type { Keys, Working } from "./state"

/** The refusal for a change whose author is not a writer at the current head, or whose signature does not verify. */
export function authorProblem(d: Working, change: PulledChange): string | undefined {
	const { author } = change
	const key = currentKeyOf(d.logState, author)
	const verified =
		key !== undefined &&
		verifyChange({
			publicKey: key,
			signature: change.signature,
			spaceId: fromHex(d.spaceId),
			author,
			epoch: change.epoch,
			logHead: change.log_head,
			blindId: change.blind_id,
			ciphertext: change.ciphertext,
			cause: change.cause,
		})
	const validity = validityOf(
		{ author, logHead: toHex(change.log_head), verified },
		d.logState,
		d.knownHeads,
	)
	if (validity.valid) return undefined
	return key !== undefined && !verified ? "bad-signature" : "not-a-writer"
}

/** The plaintext record a change decrypts to under its epoch's keys, or the code of the failure. */
export function decrypt(d: Working, change: PulledChange, keys: Keys): RecordPlaintext | string {
	try {
		return decryptRecord({
			spaceKey: keys.spaceKey,
			indexKey: keys.indexKey,
			spaceId: fromHex(d.spaceId),
			epoch: change.epoch,
			blindId: change.blind_id,
			ciphertext: change.ciphertext,
		})
	} catch (error) {
		return codeOf(error)
	}
}
