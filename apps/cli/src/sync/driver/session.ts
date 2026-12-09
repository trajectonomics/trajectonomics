import type { Database } from "bun:sqlite"
import type { Random } from "@trajectonomics/sync-core"
import type { AppError } from "../../errors"
import type { Clock, Ledger } from "../../store/types"
import type { Deps } from "../engine"
import type { KeysFile } from "../keys/keys-file"
import type { RelayClient } from "../relay/client"

/**
 * What one sync run works with: the ledger's database, this device's keys and relay, and the clock and
 * randomness it may use. `hooks.beforeCommit` is for tests only: it runs before the write's transaction
 * opens, so a write another connection makes then is one the re-compare reads (ADR-0095 §5).
 */
export type Session = {
	readonly home: string
	readonly db: Database
	readonly keys: KeysFile
	readonly relay: RelayClient
	readonly now: () => number
	readonly random: Random
	readonly hooks?: { readonly beforeCommit?: () => void | Promise<void> }
	/** The ledger as the store reads it now, for the plan-summary duty; absent in tests that do not set it. */
	readonly readLedger?: () => Ledger | AppError
}

/** What a command provides before this device's keys are known: the database, the relay and the clock. */
export type Ambient = Omit<Session, "keys">

export function sessionOf(ambient: Ambient, keys: KeysFile): Session {
	return { ...ambient, keys }
}

/** The engine's clock and randomness for one step, read from the session's clock now. */
export function depsOf(session: Session): Deps {
	return { nowMs: session.now(), random: session.random }
}

/** The Store's clock, read from the session's clock, for the writes that go through the Store's own checks. */
export function storeClockOf(session: Session): Clock {
	return () => new Date(session.now())
}

/** How many verdicts of each kind a run gave (ADR-0095 §8). */
export type Counts = {
	readonly applied: number
	readonly held: number
	readonly refused: number
	readonly warned: number
}

/** A record named by its type and id. */
export type RecordRef = { readonly type: string; readonly id: string }

/** A space this cycle departed (ADR-0095 §11): its id, and why this device detached it. */
export type DepartedSpace = {
	readonly spaceId: string
	readonly reason: "removed" | "left" | "deleted" | "other-device"
}

/**
 * What a pull cycle did (ADR-0095 §5 to §9): what it pulled and wrote, what it kept for review, and its device comparison.
 */
export type CycleSummary = {
	readonly attempts: number
	readonly pulled: number
	readonly verdicts: Counts
	readonly written: readonly RecordRef[]
	readonly review: readonly (RecordRef & { readonly codes: readonly string[] })[]
	readonly comparison: { readonly agree: number; readonly disagree: readonly string[] } | null
	readonly departed: readonly DepartedSpace[]
}
