import type { Database } from "bun:sqlite"
import type { Random } from "@trajectonomics/sync-core"
import type { Clock } from "../../store/types"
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
	/**
	 * The spaces whose deletion by the owner a committed write in this run accepted, including inner pulls whose
	 * summaries their caller drops. A run that renders `deleted_spaces` reports and clears it at its end; every
	 * other command leaves it as it is, and the stored deletion is what `sync status` then shows.
	 */
	readonly deletedSpaces: Set<string>
	readonly hooks?: { readonly beforeCommit?: () => void | Promise<void> }
}

/** What a command provides before this device's keys are known: the database, the relay and the clock. */
export type Ambient = Omit<Session, "keys" | "deletedSpaces">

export function sessionOf(ambient: Ambient, keys: KeysFile): Session {
	return { ...ambient, keys, deletedSpaces: new Set() }
}

/** The spaces deleted this run, sorted, with the record cleared so a later report on this session names none. */
export function takeDeletedSpaces(session: Session): string[] {
	const taken = [...session.deletedSpaces].sort()
	session.deletedSpaces.clear()
	return taken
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

/**
 * What a pull cycle did (ADR-0095 §5 to §9): what it pulled and wrote, what it kept for review, its device comparison,
 * and the spaces whose deletion by the owner this cycle accepted.
 */
export type CycleSummary = {
	readonly attempts: number
	readonly pulled: number
	readonly verdicts: Counts
	readonly written: readonly RecordRef[]
	readonly review: readonly (RecordRef & { readonly codes: readonly string[] })[]
	readonly comparison: { readonly agree: number; readonly disagree: readonly string[] } | null
	readonly deletedSpaces: readonly string[]
}
