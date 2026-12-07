import {
	ed25519PublicKey,
	type JsonObject,
	type Kind,
	toHex,
	x25519PublicKey,
} from "../../src/index"
import { fixed } from "./helpers"

/** A member's account id, which every entry names. */
export const accountOf = (name: string): string => `acc-${name}`

/** The Ed25519 seed for a key name. A key rotation signs under a new key name. */
export const seedOf = (keyName: string): Uint8Array => fixed(`log identity seed ${keyName}`, 32)

/** The public keys of a key name, as lowercase hex. */
export function publicKeysOf(keyName: string): { x25519: string; ed25519: string } {
	const x25519 = x25519PublicKey(fixed(`log x25519 ${keyName}`, 32))
	return { x25519: toHex(x25519), ed25519: toHex(ed25519PublicKey(seedOf(keyName))) }
}

/** The public keys of an account, under the key name it signs with. */
export const keysBody = (name: string, keyName: string = name): JsonObject => ({
	account_id: accountOf(name),
	public_keys: publicKeysOf(keyName),
})

/** One planned entry: who writes it, with which key, and what it does. Overrides break one rule on purpose. */
export type Step = {
	readonly by: string
	readonly signer?: string
	readonly kind: Kind
	readonly body: JsonObject
	readonly epoch: number
	readonly commit?: boolean
	readonly envelopes?: boolean
	readonly n?: number
	readonly prevHash?: string
	readonly spaceId?: string
}
