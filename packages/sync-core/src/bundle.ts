import { concat, expectLength, fromLowerHex, toHex, utf8 } from "./bytes"
import { sign, verify } from "./ed25519"
import { canonicalize } from "./jcs"
import { LABELS } from "./labels"
import { ED25519_PUBLIC_BYTES, SUITE_1, sha256, X25519_BYTES } from "./suite"
import type { Wrap } from "./wrap-types"

/** Non-empty, even-length, lowercase hexadecimal: the spelling of a sealed identity. */
const LOWER_HEX = /^(?:[0-9a-f]{2})+$/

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
	/**
	 * The old identity keys sealed under this bundle's new ARK with `LABELS.identity` (ADR 0012,
	 * decision 5). Present only while a forced rotation is in progress; signed only when present, so
	 * a bundle without it keeps its signed bytes.
	 */
	readonly previousEncryptedIdentity?: string
}

export type SignedKeyBundle = KeyBundle & {
	readonly signature: string
}

/** What a device already knows when it reads a bundle from the relay. */
export type BundleExpectation = {
	readonly trustedSigningKey: Uint8Array
	readonly accountId: string
	readonly lastSeenVersion: number
}

/**
 * Signs a bundle with the identity signing key and returns it with its signature. The signed bytes
 * are the bundle label and the JCS of the bundle's signed fields, so a signed bundle that is
 * re-signed with a new version verifies (ADR 0003, decision 5).
 */
export function signKeyBundle(input: {
	readonly bundle: KeyBundle
	readonly ed25519Seed: Uint8Array
}): SignedKeyBundle {
	const body = bodyOf(input.bundle)
	const signature = sign({ seed: input.ed25519Seed, message: bundleMessage(body) })
	return { ...body, signature: toHex(signature) }
}

/**
 * True only when all of these hold: the signature verifies under `trustedSigningKey`, the device's
 * own key; the bundle names that key as its Ed25519 public key; the account id and suite match;
 * and the version is not older than `lastSeenVersion`. The key inside the bundle is never trusted,
 * so a relay that keeps old wraps, raises the version and signs with its own key gets `false`.
 */
export function verifyKeyBundle(signed: SignedKeyBundle, expected: BundleExpectation): boolean {
	expectLength("trusted signing key", expected.trustedSigningKey, ED25519_PUBLIC_BYTES)
	if (signed.suite !== SUITE_1 || signed.accountId !== expected.accountId) return false
	if (typeof signed.version !== "number" || signed.version < expected.lastSeenVersion) return false
	if (typeof signed.publicKeys !== "object" || signed.publicKeys === null) return false
	if (signed.publicKeys.ed25519 !== toHex(expected.trustedSigningKey)) return false
	if (hexOrEmpty(signed.publicKeys.x25519).length !== X25519_BYTES) return false
	if (!previousIsValid(signed)) return false
	const message = bundleMessageOrUndefined(bodyOf(signed))
	if (message === undefined) return false
	return verify({
		publicKey: expected.trustedSigningKey,
		message,
		signature: hexOrEmpty(signed.signature),
	})
}

/**
 * The safety code of an account: the first 20 bytes of SHA-256(X25519 public ‖ Ed25519 public),
 * shown as five groups of eight decimal digits. Each group is a 4-byte big-endian integer taken
 * mod 10^8 and zero-padded. The groups are separated by one space. Both keys are 32 bytes.
 */
export function safetyCode(publicKeys: {
	readonly x25519: Uint8Array
	readonly ed25519: Uint8Array
}): string {
	expectLength("X25519 public key", publicKeys.x25519, X25519_BYTES)
	expectLength("Ed25519 public key", publicKeys.ed25519, ED25519_PUBLIC_BYTES)
	const digest = sha256(concat(publicKeys.x25519, publicKeys.ed25519)).subarray(0, 20)
	const view = new DataView(digest.buffer, digest.byteOffset, digest.byteLength)
	const groups: string[] = []
	for (let offset = 0; offset < 20; offset += 4) {
		groups.push((view.getUint32(offset, false) % 100_000_000).toString().padStart(8, "0"))
	}
	return groups.join(" ")
}

/** The bytes a bundle signature covers: the bundle label, then the JCS of the signed fields. */
export function bundleMessage(body: KeyBundle): Uint8Array {
	return concat(utf8(LABELS.bundle), utf8(canonicalize(bodyOf(body))))
}

function bundleMessageOrUndefined(body: KeyBundle): Uint8Array | undefined {
	try {
		return bundleMessage(body)
	} catch {
		return undefined
	}
}

/** The bytes of a lowercase hex string a relay sent (ADR 0011, decision 4), or none when it is not. */
function hexOrEmpty(hex: string): Uint8Array {
	try {
		return fromLowerHex(hex)
	} catch {
		return new Uint8Array(0)
	}
}

/**
 * A `previousEncryptedIdentity`, when present, is non-empty lowercase hex (ADR 0012, decision 5). A
 * non-string value is refused like any other spelling that is not that.
 */
function previousIsValid(bundle: KeyBundle): boolean {
	const previous = bundle.previousEncryptedIdentity
	return previous === undefined || (typeof previous === "string" && LOWER_HEX.test(previous))
}

/**
 * Only the signed fields, so an extra field is never signed over and a stale signature is never reused.
 * `previousEncryptedIdentity` is signed only when the bundle carries it, so a bundle without it signs
 * exactly the bytes it signed before ADR 0012.
 */
function bodyOf(bundle: KeyBundle): KeyBundle {
	return {
		version: bundle.version,
		suite: bundle.suite,
		accountId: bundle.accountId,
		publicKeys: bundle.publicKeys,
		encryptedIdentity: bundle.encryptedIdentity,
		wraps: bundle.wraps,
		...(bundle.previousEncryptedIdentity === undefined
			? {}
			: { previousEncryptedIdentity: bundle.previousEncryptedIdentity }),
	}
}
