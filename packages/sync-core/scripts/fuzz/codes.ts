import type { SyncErrorCode } from "../../src/index"

/** Every code a `SyncError` carries at run time. The type check below fails when one is missing from the list. */
export const SYNC_ERROR_CODES = [
	"invalid-input",
	"random-length",
	"bad-length",
	"bad-character",
	"bad-check",
	"unsupported-suite",
	"ciphertext-too-short",
	"authentication-failed",
	"argon2-params",
	"invalid-json-value",
	"invalid-plaintext",
	"blind-id-mismatch",
	"commitment-mismatch",
	"invalid-clock",
	"unknown-currency",
] as const satisfies readonly SyncErrorCode[]

type Missing = Exclude<SyncErrorCode, (typeof SYNC_ERROR_CODES)[number]>

export const ALL_CODES_LISTED: [Missing] extends [never] ? true : false = true

export const isSyncCode = (code: string): boolean =>
	(SYNC_ERROR_CODES as readonly string[]).includes(code)
