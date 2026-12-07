/**
 * An account of a run: its index, and the id the log and the relay name it by. Its identity keys are
 * a pure function of the seed, the index and the key generation (`keyring.account`), so a key-change
 * is a new generation and the keys of the old one stay reproducible (ADR 0003).
 */
export type Account = {
	readonly index: number
	readonly id: string
}

export const accountAt = (index: number): Account => ({ index, id: `acc-${index}` })
