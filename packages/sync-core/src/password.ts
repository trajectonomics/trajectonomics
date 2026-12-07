import { argon2id } from "hash-wasm"
import { isWellFormed, utf8 } from "./bytes"
import { SyncError } from "./errors"

/**
 * Argon2id parameters as stored with a password wrap: `m` is memory in KiB, `t` is passes, `p` is
 * lanes. A later suite raises them by re-wrapping on the next unlock (ADR 0003, decision 2).
 */
export type Argon2Params = {
	readonly m: number
	readonly t: number
	readonly p: number
}

/** Suite 1: 64 MiB, 3 passes, 1 lane, a 16-byte salt and a 32-byte output. */
export const SUITE_1_ARGON2: Argon2Params = { m: 65536, t: 3, p: 1 }
export const ARGON2_SALT_BYTES = 16
export const ARGON2_OUTPUT_BYTES = 32

/** The ceilings a device accepts in stored parameters (ADR 0003, decision 5). */
const MAX_MEMORY_KIB = 1024 * 1024
const MAX_PASSES = 10
const MAX_LANES = 16

/**
 * The form the password wrap's AAD carries: `m:t:p`, with no padding or separator other than the
 * colons.
 */
export function encodeArgon2Params(params: Argon2Params): string {
	return `${params.m}:${params.t}:${params.p}`
}

/** Throws `argon2-params` unless the stored parameters are an object whose m, t and p are numbers. */
function checkArgon2Shape(params: Argon2Params): void {
	if (typeof params !== "object" || params === null) {
		throw new SyncError("argon2-params", "Argon2id parameters are not an object")
	}
	for (const value of [params.m, params.t, params.p]) {
		if (typeof value !== "number") {
			throw new SyncError("argon2-params", "Argon2id m, t and p must be numbers")
		}
	}
}

/**
 * Throws `argon2-params` unless each value is a positive safe integer within the ceilings: at most
 * 1 GiB of memory, 10 passes and 16 lanes. Lanes are an integer from 1 to 16.
 */
export function checkArgon2Params(params: Argon2Params): void {
	checkArgon2Shape(params)
	for (const [name, value] of [
		["m", params.m],
		["t", params.t],
		["p", params.p],
	] as const) {
		if (!Number.isSafeInteger(value) || value < 1) {
			throw new SyncError("argon2-params", `Argon2id ${name} must be a positive integer`)
		}
	}
	if (params.m > MAX_MEMORY_KIB)
		throw new SyncError("argon2-params", "Argon2id memory is above 1 GiB")
	if (params.t > MAX_PASSES) throw new SyncError("argon2-params", "Argon2id passes are above 10")
	if (params.p > MAX_LANES) throw new SyncError("argon2-params", "Argon2id lanes are above 16")
}

/**
 * Refuses parameters a new wrap may not use: below suite 1's, or above a device's ceilings. A
 * device never writes a cheaper wrap than suite 1.
 */
export function checkWrapParams(params: Argon2Params): void {
	checkArgon2Params(params)
	if (params.m < SUITE_1_ARGON2.m || params.t < SUITE_1_ARGON2.t || params.p < SUITE_1_ARGON2.p) {
		throw new SyncError("argon2-params", "Argon2id parameters are below suite 1")
	}
}

/**
 * The parameters a device uses for a stored wrap. A value below suite 1's is raised to it, and a
 * value above a ceiling is rejected, so a relay can't make a device hang by inflating the cost.
 */
export function clampArgon2Params(params: Argon2Params): Argon2Params {
	checkArgon2Params(params)
	return {
		m: Math.max(params.m, SUITE_1_ARGON2.m),
		t: Math.max(params.t, SUITE_1_ARGON2.t),
		p: Math.max(params.p, SUITE_1_ARGON2.p),
	}
}

/**
 * Stretches a sync password into a 32-byte wrap key with Argon2id. The password is Unicode-
 * normalised to NFC and then encoded as UTF-8, so one person's password typed on two keyboards
 * gives the same key (ADR 0003, decision 7).
 */
export async function deriveArgon2Key(input: {
	readonly password: string
	readonly salt: Uint8Array
	readonly params: Argon2Params
}): Promise<Uint8Array> {
	if (input.params.m < 8 * input.params.p) {
		throw new SyncError("argon2-params", "Argon2id memory is below 8 KiB per lane")
	}
	if (!isWellFormed(input.password)) {
		throw new SyncError(
			"invalid-input",
			"the password has a lone surrogate, which has no UTF-8 form",
		)
	}
	const key = await argon2id({
		password: utf8(input.password.normalize("NFC")),
		salt: input.salt,
		parallelism: input.params.p,
		iterations: input.params.t,
		memorySize: input.params.m,
		hashLength: ARGON2_OUTPUT_BYTES,
		outputType: "binary",
	})
	return new Uint8Array(key)
}
