/**
 * The limits of ADR 0002, decision 5. A push's size is the sum of its changes' decoded ciphertext
 * lengths, and a pull page is at least one change. A ciphertext is at least 41 bytes (suite, nonce
 * and tag), and a log append carries at most 2048 envelopes (ADR 0004, decision 2).
 */
export const WIRE_LIMITS: {
	readonly ciphertextMinBytes: number
	readonly ciphertextBytes: number
	readonly pushChanges: number
	readonly pushBytes: number
	readonly pullPage: number
	readonly envelopesPerAppend: number
} = {
	ciphertextMinBytes: 41,
	ciphertextBytes: 64 * 1024,
	pushChanges: 500,
	pushBytes: 4 * 1024 * 1024,
	pullPage: 1000,
	envelopesPerAppend: 2048,
}
