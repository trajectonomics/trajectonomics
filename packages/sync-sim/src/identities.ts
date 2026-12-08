import { ed25519PublicKey, toHex, x25519PublicKey } from "@trajectonomics/sync-core"
import { bytesFrom } from "./random"

/** An account and its identity keys (ADR 0003). Its devices all sign with the one Ed25519 key. */
export type Account = {
	readonly index: number
	readonly id: string
	readonly ed25519: Uint8Array
	readonly ed25519Public: Uint8Array
	readonly publicKeys: { readonly x25519: string; readonly ed25519: string }
}

export function makeAccount(index: number, rng: () => number): Account {
	const ed25519 = bytesFrom(rng, 32)
	const x25519 = bytesFrom(rng, 32)
	const ed25519Public = ed25519PublicKey(ed25519)
	return {
		index,
		id: `acc-${index}`,
		ed25519,
		ed25519Public,
		publicKeys: { x25519: toHex(x25519PublicKey(x25519)), ed25519: toHex(ed25519Public) },
	}
}
