import { blindId, fromHex, recordAad, recordKey, seal, toHex, utf8 } from "../../src/index"
import { FIX } from "./fixtures"
import { fixed } from "./helpers"

/**
 * The inputs of a `record-decrypt` case whose ciphertext seals `plaintext` itself, under FIX's space
 * key at epoch 2 and the blind id of `type` and `id`. The record key, the AAD and the blind id are
 * the ones a real record has, so a case that changes only the plaintext tests only the plaintext's
 * reading (ADR 0003, decision 4; ADR 0011, decision 3). `nonce` names the fixed nonce's stream.
 */
export function recordDecryptInputs(
	plaintext: string,
	nonce: string,
	type = "account",
	id = "acct-cash",
): Record<string, unknown> {
	const blind = blindId(fromHex(FIX.indexKey), type, id)
	const ciphertext = seal({
		key: recordKey(fromHex(FIX.spaceKey)),
		plaintext: utf8(plaintext),
		aad: recordAad(fromHex(FIX.spaceId), 2, blind),
		random: (length) => fixed(`record plaintext ${nonce}`, length),
	})
	return {
		spaceKey: FIX.spaceKey,
		indexKey: FIX.indexKey,
		spaceId: FIX.spaceId,
		epoch: 2,
		blindId: toHex(blind),
		ciphertext: toHex(ciphertext),
	}
}
