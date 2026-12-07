import {
	concat,
	ed25519PublicKey,
	type Random,
	sha256,
	toHex,
	utf8,
	x25519PublicKey,
} from "@trajectonomics/sync-core"

/** Deterministic bytes of a length, from a label. */
export function fixed(label: string, length: number): Uint8Array {
	const parts: Uint8Array[] = []
	for (let i = 0; parts.length * 32 < length; i += 1) {
		parts.push(sha256(utf8(`${label}\u0000${i}`)))
	}
	return concat(...parts).slice(0, length)
}

export const SPACE_BYTES = fixed("relay test space", 16)
export const SPACE_ID = toHex(SPACE_BYTES)
export const NOW = 1_800_000_000_000

export type PublicKeys = { readonly x25519: string; readonly ed25519: string }

/** A person: the account id, the Ed25519 seed that signs for them, and their public keys. */
export type Person = { readonly id: string; readonly seed: Uint8Array; readonly keys: PublicKeys }

export const seedOf = (name: string): Uint8Array => fixed(`seed ${name}`, 32)

export function keysFor(name: string): PublicKeys {
	return {
		x25519: toHex(x25519PublicKey(fixed(`x25519 ${name}`, 32))),
		ed25519: toHex(ed25519PublicKey(seedOf(name))),
	}
}

export function person(name: string): Person {
	return { id: `acc-${name}`, seed: seedOf(name), keys: keysFor(name) }
}

/** A counter-driven `Random`, so two runs over the same requests draw the same bytes. */
export function counterRandom(label = "random"): Random {
	let draws = 0
	return (length) => {
		draws += 1
		return fixed(`${label} ${draws}`, length)
	}
}
