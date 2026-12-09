import {
	concat,
	drawBytes,
	expectLength,
	fromLowerHex,
	lengthPrefixed,
	type Random,
	toHex,
	utf8,
} from "./bytes"
import { ARK_BYTES } from "./identity"
import { LABELS } from "./labels"
import {
	ARGON2_SALT_BYTES,
	type Argon2Params,
	checkArgon2Params,
	checkWrapParams,
	clampArgon2Params,
	deriveArgon2Key,
	encodeArgon2Params,
	SUITE_1_ARGON2,
} from "./password"
import { seal } from "./suite"
import type { PasswordWrap } from "./wrap-types"
import { openWrapped } from "./wraps"

/**
 * Wraps the ARK under the sync password at suite 1's parameters, or at stricter ones within the
 * ceilings. Anything else throws `argon2-params`. The AAD is the password label, the account id
 * and the Argon2id parameters as `m:t:p`, each length-prefixed (ADR 0003, decision 3).
 */
export async function wrapArkWithPassword(input: {
	readonly ark: Uint8Array
	readonly password: string
	readonly accountId: string
	readonly params?: Argon2Params
	readonly random: Random
}): Promise<PasswordWrap> {
	expectLength("account root key", input.ark, ARK_BYTES)
	const params = input.params ?? SUITE_1_ARGON2
	checkWrapParams(params)
	return wrapArkWithPasswordUnchecked({ ...input, params })
}

/**
 * Wraps the ARK with the parameters it is given, without suite 1's floor or the ceilings. Tests and
 * the vectors use it for small parameters. The package entry point does not export it.
 */
export async function wrapArkWithPasswordUnchecked(input: {
	readonly ark: Uint8Array
	readonly password: string
	readonly accountId: string
	readonly params: Argon2Params
	readonly random: Random
}): Promise<PasswordWrap> {
	expectLength("account root key", input.ark, ARK_BYTES)
	const salt = drawBytes(input.random, ARGON2_SALT_BYTES)
	const key = await deriveArgon2Key({ password: input.password, salt, params: input.params })
	const sealed = seal({
		key,
		plaintext: input.ark,
		aad: passwordAad(input.accountId, input.params),
		random: input.random,
	})
	return {
		kind: "password",
		argon2: copyParams(input.params),
		salt: toHex(salt),
		sealed: toHex(sealed),
	}
}

/**
 * Opens a password wrap. The stored parameters are clamped first, as a device does (ADR 0003,
 * decision 5), so a relay can't make it run a cheaper or costlier derivation than suite 1 allows.
 */
export async function unwrapArkWithPassword(input: {
	readonly wrap: PasswordWrap
	readonly password: string
	readonly accountId: string
}): Promise<Uint8Array> {
	return openPasswordWrap({ ...input, params: clampArgon2Params(input.wrap.argon2) })
}

/**
 * Opens a password wrap with the parameters it is given, without clamping them. Devices use
 * `unwrapArkWithPassword`. Tests and the vectors use this for a wrap made with small parameters.
 */
export async function openPasswordWrap(input: {
	readonly wrap: PasswordWrap
	readonly password: string
	readonly accountId: string
	readonly params: Argon2Params
}): Promise<Uint8Array> {
	checkArgon2Params(input.params)
	const salt = expectLength("password salt", fromLowerHex(input.wrap.salt), ARGON2_SALT_BYTES)
	const key = await deriveArgon2Key({ password: input.password, salt, params: input.params })
	return openWrapped(input.wrap.sealed, key, passwordAad(input.accountId, input.params))
}

function passwordAad(accountId: string, params: Argon2Params): Uint8Array {
	return concat(
		utf8(LABELS.arkPassword),
		lengthPrefixed(accountId),
		lengthPrefixed(encodeArgon2Params(params)),
	)
}

function copyParams(params: Argon2Params): Argon2Params {
	return { m: params.m, t: params.t, p: params.p }
}
