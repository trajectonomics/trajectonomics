import { concat, drawBytes, expectLength, fromLowerHex, type Random, toHex, utf8 } from "./bytes"
import { ed25519PublicKey, x25519PublicKey } from "./ed25519"
import { LABELS } from "./labels"
import { ED25519_SEED_BYTES, open, seal, X25519_BYTES } from "./suite"

/** The account root key: 32 random bytes made on the first device (ADR 0003, decision 1). */
export const ARK_BYTES = 32

/** The identity keys: X25519 to receive, Ed25519 to sign. Their public halves are shared. */
export type Identity = {
	readonly x25519Private: Uint8Array
	readonly x25519Public: Uint8Array
	readonly ed25519Seed: Uint8Array
	readonly ed25519Public: Uint8Array
}

/** Makes a fresh account root key. */
export function makeAccountRootKey(random: Random): Uint8Array {
	return drawBytes(random, ARK_BYTES)
}

/** Makes a fresh identity key pair from 32 random bytes per key. */
export function makeIdentity(random: Random): Identity {
	const x25519Private = drawBytes(random, X25519_BYTES)
	const ed25519Seed = drawBytes(random, ED25519_SEED_BYTES)
	return {
		x25519Private,
		x25519Public: x25519PublicKey(x25519Private),
		ed25519Seed,
		ed25519Public: ed25519PublicKey(ed25519Seed),
	}
}

/** Encrypts the identity private keys under the ARK, with the identity label as AAD. */
export function sealIdentity(input: {
	readonly ark: Uint8Array
	readonly identity: Identity
	readonly random: Random
}): string {
	expectLength("account root key", input.ark, ARK_BYTES)
	const sealed = seal({
		key: input.ark,
		plaintext: concat(input.identity.x25519Private, input.identity.ed25519Seed),
		aad: utf8(LABELS.identity),
		random: input.random,
	})
	return toHex(sealed)
}

/** Opens the identity private keys and derives their public halves. */
export function openIdentity(input: {
	readonly ark: Uint8Array
	readonly encryptedIdentity: string
}): Identity {
	expectLength("account root key", input.ark, ARK_BYTES)
	const plaintext = expectLength(
		"identity keys",
		open({
			key: input.ark,
			sealed: fromLowerHex(input.encryptedIdentity),
			aad: utf8(LABELS.identity),
		}),
		X25519_BYTES + ED25519_SEED_BYTES,
	)
	const x25519Private = plaintext.slice(0, X25519_BYTES)
	const ed25519Seed = plaintext.slice(X25519_BYTES)
	return {
		x25519Private,
		x25519Public: x25519PublicKey(x25519Private),
		ed25519Seed,
		ed25519Public: ed25519PublicKey(ed25519Seed),
	}
}
