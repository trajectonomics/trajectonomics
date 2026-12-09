/**
 * Simulated time is the tick counter (root rule 4): tick N is `BASE_MS + N` minutes, and a device adds
 * its own drift. BASE_MS is 2026-01-01T00:00:00Z.
 */
export const BASE_MS: number = 1_767_225_600_000
export const TICK_MS = 60_000
export const HOUR_MS = 3_600_000
export const DRIFT_LIMIT_MINUTES = 1500
export const SETTLE_SHIFT_MS: number = 50 * HOUR_MS
export const PULL_LIMIT = 50
export const TIMEOUT_TICKS = 6
export const DRAIN_LIMIT = 400
/** The share of held pulls the settle rounds 1 and 2 deny (ADR 0002, decision 4): a deny re-pushes a whole page. */
export const DENY_CHANCE = 0.25
export const SETTLE_ROUNDS = 8
export const TXN_IDS = 12
export const NOTE_IDS = 8
export const LEG_ACCOUNTS: readonly string[] = ["cash", "food", "transport", "salary"]

/** The independent streams a run draws from, so each concern can change without moving the others. */
export const SALT = {
	setup: 1,
	events: 2,
	nonces: 3,
	settle: 4,
	space: 6,
	index: 7,
	spaceKey: 8,
	envelope: 9,
	mass: 10,
	/** The relay's random draws (generations). Envelope streams take 9 to 11 in space 0, so 12 is free. */
	relay: 12,
	/** Membership entries' model envelope bytes (`member-entry.ts`). */
	member: 13,
	/** An account's later key generations (`keys.ts`): generation 0 is its setup keys. */
	accountKey: 14,
} as const

/** The text every edit writes, so the relay's stored bytes can be scanned for plain text (ADR 0008). */
export const markerOf = (seed: number): string => `SIMMARK-${seed}-`
