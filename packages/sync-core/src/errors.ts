/**
 * Every failure this package reports. Callers branch on `code`, never on the message.
 *
 * - `invalid-input`: an argument has the wrong shape, length or range.
 * - `random-length`: the caller's random source returned the wrong number of bytes.
 * - `bad-length`, `bad-character`, `bad-check`: a recovery key that cannot be decoded.
 * - `unsupported-suite`: a ciphertext starts with a suite byte this code does not know.
 * - `ciphertext-too-short`: a sealed value is shorter than its own framing.
 * - `authentication-failed`: an AEAD or HPKE open failed (wrong key, wrong AAD, or tampering).
 * - `argon2-params`: stored Argon2id parameters are outside the range a device will use.
 * - `invalid-json-value`: a value outside the JCS subset (ADR 0003, decision 4).
 * - `invalid-plaintext`: a decrypted record does not have the expected shape.
 * - `blind-id-mismatch`: a decrypted record's type and id do not reproduce its blind id.
 * - `commitment-mismatch`: a key does not match its epoch's key commitment.
 * - `invalid-clock`: a hybrid logical clock is not 32 lowercase hex characters in the clock format.
 * - `clock-conflict`: two field values carry the same clock but differ, which no edit can produce.
 * - `unknown-currency`: a currency code has no minor-unit count in `MINOR_DIGITS`.
 */
export type SyncErrorCode =
	| "invalid-input"
	| "random-length"
	| "bad-length"
	| "bad-character"
	| "bad-check"
	| "unsupported-suite"
	| "ciphertext-too-short"
	| "authentication-failed"
	| "argon2-params"
	| "invalid-json-value"
	| "invalid-plaintext"
	| "blind-id-mismatch"
	| "commitment-mismatch"
	| "invalid-clock"
	| "clock-conflict"
	| "unknown-currency"

export class SyncError extends Error {
	readonly code: SyncErrorCode

	constructor(code: SyncErrorCode, message: string) {
		super(message)
		this.name = "SyncError"
		this.code = code
		Object.setPrototypeOf(this, SyncError.prototype)
	}
}
