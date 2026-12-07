import { argon2id } from "hash-wasm"
import { utf8 } from "./bytes"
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

/** A device refuses stored parameters above 1 GiB of memory or 10 passes (ADR 0003, decision 5). */
const MAX_MEMORY_KIB = 1024 * 1024
const MAX_PASSES = 10

/**
 * The form the password wrap's AAD carries: `m:t:p`, with no padding or separator other than the
 * colons.
 */
export function encodeArgon2Params(params: Argon2Params): string {
	return `${params.m}:${params.t}:${params.p}`
}

/**
 * The parameters a device uses for a stored wrap. A value below suite 1's is raised to it, and a
 * value above 1 GiB of memory or 10 passes is rejected, so a relay can't make a device hang by
 * inflating the cost. Parallelism has no ceiling in the ADR, so only its positivity is checked.
 */
export function clampArgon2Params(params: Argon2Params): Argon2Params {
	for (const [name, value] of [
		["m", params.m],
		["t", params.t],
		["p", params.p],
	] as const) {
		if (!Number.isSafeInteger(value) || value < 1) {
			throw new SyncError("argon2-params", `Argon2id ${name} must be a positive integer`)
		}
	}
	if (params.m > MAX_MEMORY_KIB) {
		throw new SyncError("argon2-params", "Argon2id memory is above 1 GiB")
	}
	if (params.t > MAX_PASSES) {
		throw new SyncError("argon2-params", "Argon2id passes are above 10")
	}
	return {
		m: Math.max(params.m, SUITE_1_ARGON2.m),
		t: Math.max(params.t, SUITE_1_ARGON2.t),
		p: Math.max(params.p, SUITE_1_ARGON2.p),
	}
}

/**
 * Stretches a sync password into a 32-byte wrap key with Argon2id. The password is taken as
 * given and encoded as UTF-8. No Unicode normalisation is applied.
 */
export async function deriveArgon2Key(input: {
	readonly password: string
	readonly salt: Uint8Array
	readonly params: Argon2Params
}): Promise<Uint8Array> {
	const key = await argon2id({
		password: utf8(input.password),
		salt: input.salt,
		parallelism: input.params.p,
		iterations: input.params.t,
		memorySize: input.params.m,
		hashLength: ARGON2_OUTPUT_BYTES,
		outputType: "binary",
	})
	return new Uint8Array(key)
}
