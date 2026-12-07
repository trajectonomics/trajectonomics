import { concat, expectLength, fromHex, lengthPrefixed, type Random, toHex, utf8 } from "./bytes"
import { SyncError } from "./errors"
import { ARK_BYTES } from "./identity"
import { LABELS } from "./labels"
import type { Argon2Params } from "./password"
import { hkdf, open, seal } from "./suite"

const KEY_BYTES = 32

/** A password wrap of the ARK. `argon2` is stored with it so a later suite can raise the cost. */
export type PasswordWrap = {
	readonly kind: "password"
	readonly argon2: Argon2Params
	readonly salt: string
	readonly sealed: string
}

export type RecoveryWrap = {
	readonly kind: "recovery"
	readonly sealed: string
}

export type EmergencyWrap = {
	readonly kind: "emergency"
	readonly kitId: string
	readonly sealed: string
}

export type Wrap = PasswordWrap | RecoveryWrap | EmergencyWrap

/** Wraps the ARK under a 32-byte recovery key: KEK = HKDF(recovery key, info = recovery label). */
export function wrapArkWithRecoveryKey(input: {
	readonly ark: Uint8Array
	readonly recoveryKey: Uint8Array
	readonly random: Random
}): RecoveryWrap {
	expectLength("account root key", input.ark, ARK_BYTES)
	expectLength("recovery key", input.recoveryKey, KEY_BYTES)
	const sealed = seal({
		key: recoveryKek(input.recoveryKey),
		plaintext: input.ark,
		aad: utf8(LABELS.arkRecovery),
		random: input.random,
	})
	return { kind: "recovery", sealed: toHex(sealed) }
}

export function unwrapArkWithRecoveryKey(input: {
	readonly wrap: RecoveryWrap
	readonly recoveryKey: Uint8Array
}): Uint8Array {
	expectLength("recovery key", input.recoveryKey, KEY_BYTES)
	return openWrapped(input.wrap.sealed, recoveryKek(input.recoveryKey), utf8(LABELS.arkRecovery))
}

/**
 * Wraps the ARK under an emergency kit key: KEK = HKDF(kit key, info = emergency label ‖ kit id),
 * and the AAD is the same label and kit id.
 */
export function wrapArkWithEmergencyKit(input: {
	readonly ark: Uint8Array
	readonly kitKey: Uint8Array
	readonly kitId: string
	readonly random: Random
}): EmergencyWrap {
	expectLength("account root key", input.ark, ARK_BYTES)
	expectLength("emergency kit key", input.kitKey, KEY_BYTES)
	const sealed = seal({
		key: emergencyKek(input.kitKey, input.kitId),
		plaintext: input.ark,
		aad: emergencyAad(input.kitId),
		random: input.random,
	})
	return { kind: "emergency", kitId: input.kitId, sealed: toHex(sealed) }
}

export function unwrapArkWithEmergencyKit(input: {
	readonly wrap: EmergencyWrap
	readonly kitKey: Uint8Array
}): Uint8Array {
	expectLength("emergency kit key", input.kitKey, KEY_BYTES)
	return openWrapped(
		input.wrap.sealed,
		emergencyKek(input.kitKey, input.wrap.kitId),
		emergencyAad(input.wrap.kitId),
	)
}

/** Opens a sealed wrap and checks that it held a 32-byte ARK. */
export function openWrapped(sealedHex: string, key: Uint8Array, aad: Uint8Array): Uint8Array {
	const ark = open({ key, sealed: fromHex(sealedHex), aad })
	if (ark.length !== ARK_BYTES) {
		throw new SyncError("invalid-input", "a wrap did not hold a 32-byte account root key")
	}
	return ark
}

function emergencyAad(kitId: string): Uint8Array {
	return concat(utf8(LABELS.arkEmergency), lengthPrefixed(kitId))
}

function recoveryKek(recoveryKey: Uint8Array): Uint8Array {
	return hkdf({
		ikm: recoveryKey,
		salt: new Uint8Array(0),
		info: utf8(LABELS.arkRecovery),
		length: KEY_BYTES,
	})
}

function emergencyKek(kitKey: Uint8Array, kitId: string): Uint8Array {
	return hkdf({
		ikm: kitKey,
		salt: new Uint8Array(0),
		info: emergencyAad(kitId),
		length: KEY_BYTES,
	})
}
