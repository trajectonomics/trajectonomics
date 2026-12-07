import { concat, fromHex, toHex, utf8 } from "./bytes"
import { sign, verify } from "./ed25519"
import { canonicalize } from "./jcs"
import { LABELS } from "./labels"
import { sha256 } from "./suite"
import type { Wrap } from "./wraps"

/**
 * The per-account key bundle, which the relay keeps as one object (ADR 0003, decision 5). Binary
 * fields are lowercase hex, so the signed form stays JCS over JSON values.
 */
export type KeyBundle = {
	readonly version: number
	readonly suite: 1
	readonly accountId: string
	readonly publicKeys: {
		readonly x25519: string
		readonly ed25519: string
	}
	readonly encryptedIdentity: string
	readonly wraps: Wrap[]
}

export type SignedKeyBundle = KeyBundle & {
	readonly signature: string
}

/**
 * Signs a bundle with the identity signing key. The signed bytes are the bundle label followed by
 * the JCS of the bundle without its signature (ADR 0003, decision 5).
 */
export function signKeyBundle(input: {
	readonly bundle: KeyBundle
	readonly ed25519Seed: Uint8Array
}): SignedKeyBundle {
	const signature = sign({ seed: input.ed25519Seed, message: bundleMessage(input.bundle) })
	return { ...input.bundle, signature: toHex(signature) }
}

/** True when the bundle's signature verifies under the Ed25519 key the bundle itself carries. */
export function verifyKeyBundle(signed: SignedKeyBundle): boolean {
	return verify({
		publicKey: fromHex(signed.publicKeys.ed25519),
		message: bundleMessage(bodyOf(signed)),
		signature: fromHex(signed.signature),
	})
}

/**
 * The safety code of an account: the first 20 bytes of SHA-256(X25519 public ‖ Ed25519 public),
 * shown as five groups of eight decimal digits. Each group is a 4-byte big-endian integer taken
 * mod 10^8 and zero-padded. The groups are separated by one space.
 */
export function safetyCode(publicKeys: {
	readonly x25519: Uint8Array
	readonly ed25519: Uint8Array
}): string {
	const digest = sha256(concat(publicKeys.x25519, publicKeys.ed25519)).subarray(0, 20)
	const view = new DataView(digest.buffer, digest.byteOffset, digest.byteLength)
	const groups: string[] = []
	for (let offset = 0; offset < 20; offset += 4) {
		groups.push((view.getUint32(offset, false) % 100_000_000).toString().padStart(8, "0"))
	}
	return groups.join(" ")
}

/** The bytes a bundle signature covers. */
export function bundleMessage(body: KeyBundle): Uint8Array {
	return concat(utf8(LABELS.bundle), utf8(canonicalize(body)))
}

/** The bundle without its signature: only the signed fields, so an extra field is never signed over. */
function bodyOf(signed: SignedKeyBundle): KeyBundle {
	return {
		version: signed.version,
		suite: signed.suite,
		accountId: signed.accountId,
		publicKeys: signed.publicKeys,
		encryptedIdentity: signed.encryptedIdentity,
		wraps: signed.wraps,
	}
}
