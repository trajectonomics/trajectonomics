import type { Argon2Params } from "./password"

/** The wrap shapes of ADR 0003, decision 5: the account root key under a sync password, a recovery key or an emergency kit. */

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
