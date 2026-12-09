import {
	applyEntry,
	fromHex,
	type LogEntry,
	type LogState,
	memberOf,
	type PulledChange,
	toHex,
} from "@trajectonomics/sync-core"
import type { AppError } from "../../errors"
import { relayError } from "../relay/failure"
import { refusedByRelay } from "./fail"
import { PULL_LIMIT } from "./pull-step"
import type { Session } from "./session"

/**
 * The scan a re-sign learns who wrote what from (cli ADR-0095 §10): the relay's pull returns only the current
 * change of each blind id, so the whole space is pulled from `seq` 0 and a later page replaces an earlier one.
 */

/** The current change of each blind id in `changes`, by blind id in hex; a later change replaces an earlier one. */
export function dedupeByBlind(changes: Iterable<PulledChange>): Map<string, PulledChange> {
	const byBlind = new Map<string, PulledChange>()
	for (const change of changes) byBlind.set(toHex(change.blind_id), change)
	return byBlind
}

/** The scanned changes a re-sign vouches for: targets' own changes at or before `cutoff`, in `seq` order. */
export function selectScanned(
	byBlind: ReadonlyMap<string, PulledChange>,
	targets: ReadonlySet<string>,
	cutoff: number,
): PulledChange[] {
	return [...byBlind.values()]
		.filter((change) => targets.has(change.author) && change.seq <= cutoff)
		.sort((a, b) => a.seq - b.seq)
}

/** The index of a log head among the heads this device knows, whose order is entry order, or undefined. */
export function headIndexOf(knownHeads: readonly string[], head: Uint8Array): number | undefined {
	const at = knownHeads.indexOf(toHex(head))
	return at < 0 ? undefined : at
}

/**
 * Each target's Ed25519 key in the latest state of `entries` that lists it: genesis replayed, then each entry
 * applied, recording members at each step. A leaver is gone from the state an entry that starts an epoch leaves,
 * so the last state that listed them is the one before they left (cli ADR-0095 §10).
 */
export function formerKeysOf(
	entries: readonly LogEntry[],
	spaceId: string,
	targets: readonly string[],
): Map<string, Uint8Array> {
	const keys = new Map<string, Uint8Array>()
	let state: LogState | undefined
	for (const entry of entries) {
		const step = applyEntry(state, entry, spaceId)
		if (!step.ok) break
		state = step.state
		for (const target of targets) {
			const member = memberOf(state, target)
			if (member !== undefined) keys.set(target, fromHex(member.public_keys.ed25519))
		}
	}
	return keys
}

/** Pulls a space from `seq` 0 to its end and keeps the current change of each blind id a target authored. */
export async function scanSpace(
	session: Session,
	spaceId: string,
	targets: ReadonlySet<string>,
	cutoff: number,
): Promise<PulledChange[] | AppError> {
	const byBlind = new Map<string, PulledChange>()
	let cursor = 0
	for (;;) {
		const reply = await session.relay.pull(spaceId, cursor, PULL_LIMIT)
		if (!reply.ok) return relayError(reply)
		for (const change of reply.body.changes) byBlind.set(toHex(change.blind_id), change)
		if (!reply.body.more) return selectScanned(byBlind, targets, cutoff)
		if (reply.body.cursor <= cursor) {
			return refusedByRelay("The sync relay sent a page that did not move the cursor.")
		}
		cursor = reply.body.cursor
	}
}
