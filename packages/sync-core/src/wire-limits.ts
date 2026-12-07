/**
 * The limits of ADR 0002, decision 5. A push's size is the sum of its changes' decoded ciphertext
 * lengths, and a pull page is at least one change.
 */
export const WIRE_LIMITS: {
	readonly ciphertextBytes: number
	readonly pushChanges: number
	readonly pushBytes: number
	readonly pullPage: number
} = {
	ciphertextBytes: 64 * 1024,
	pushChanges: 500,
	pushBytes: 4 * 1024 * 1024,
	pullPage: 1000,
}
