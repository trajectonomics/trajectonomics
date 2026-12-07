import {
	fromHex,
	type KeyBundle,
	type SignedKeyBundle,
	sealEnvelope,
	signKeyBundle,
	toBase64url,
	wrapArkWithRecoveryKey,
} from "../../src/index"
import { fixed, fixedHex } from "./helpers"
import { accountOf, publicKeysOf, seedOf } from "./log-builder"
import { randomOf, SPACE_ID } from "./scenario-helpers"

/** A signed key bundle at `version`: `signer` signs it, and `keys` names the public keys it carries. */
export function bundleOf(version: number, signer: string, keys: string = signer): SignedKeyBundle {
	const body: KeyBundle = {
		version,
		suite: 1,
		accountId: accountOf("ana"),
		publicKeys: publicKeysOf(keys),
		encryptedIdentity: fixedHex(`scenario identity v${version}`, 72),
		wraps: [
			wrapArkWithRecoveryKey({
				ark: fixed("account root key", 32),
				recoveryKey: fixed(`scenario recovery v${version}`, 32),
				random: randomOf(`scenario bundle v${version} signed by ${signer} with ${keys}`),
			}),
		],
	}
	return signKeyBundle({ bundle: body, ed25519Seed: seedOf(signer) })
}

/** An envelope for ana: an epoch's keys sealed to her X25519 key, under a label of its own. */
export async function sealedFor(
	epoch: number,
	label: string,
	keys: { readonly spaceKey: Uint8Array; readonly indexKey: Uint8Array },
): Promise<string> {
	const sealed = await sealEnvelope({
		recipientPublicKey: fromHex(publicKeysOf("ana").x25519),
		recipientId: accountOf("ana"),
		spaceId: fromHex(SPACE_ID),
		epoch,
		spaceKey: keys.spaceKey,
		indexKey: keys.indexKey,
		random: randomOf(label),
	})
	return toBase64url(sealed)
}
