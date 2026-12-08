import {
	makeAccountRootKey,
	makeIdentity,
	type SignedKeyBundle,
	sealIdentity,
	signKeyBundle,
	toHex,
} from "@trajectonomics/sync-core"
import { cryptoRandom } from "../random"

/** A well-formed signed bundle with no wraps, for tests that need a body the client will send. */
export function signedTestBundle(accountId = "local"): SignedKeyBundle {
	const identity = makeIdentity(cryptoRandom)
	const ark = makeAccountRootKey(cryptoRandom)
	return signKeyBundle({
		bundle: {
			version: 1,
			suite: 1,
			accountId,
			publicKeys: {
				x25519: toHex(identity.x25519Public),
				ed25519: toHex(identity.ed25519Public),
			},
			encryptedIdentity: sealIdentity({ ark, identity, random: cryptoRandom }),
			wraps: [],
		},
		ed25519Seed: identity.ed25519Seed,
	})
}
