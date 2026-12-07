import {
	type Envelope,
	entryHash,
	envelopesHash,
	fromHex,
	GENESIS_PREV_HASH,
	type Kind,
	keyCommit,
	type LogEntry,
	SEALED_BYTES,
	signEntry,
	toHex,
	type UnsignedEntry,
} from "../../src/index"
import { FIX } from "./fixtures"
import { fixed } from "./helpers"
import { accountOf, type Step, seedOf } from "./log-people"

export * from "./log-people"
export * from "./log-steps"

const ENVELOPED: readonly Kind[] = ["genesis", "add", "key-change"]

/** The envelopes that travel with an entry that starts epoch `epoch`: one sealed value of the exact size. */
export function envelopesFor(epoch: number): Envelope[] {
	return [{ recipient: accountOf("ana"), epoch, sealed: fixed(`sealed ${epoch}`, SEALED_BYTES) }]
}

/** Signs the planned entries in order, each chained to the head before it, after the `base` entries. */
export function buildLog(steps: readonly Step[], base: readonly LogEntry[] = []): LogEntry[] {
	const entries: LogEntry[] = [...base]
	for (const step of steps) {
		const entry = signEntry({
			entry: unsignedFor(step, entries),
			ed25519Seed: seedOf(step.signer ?? step.by),
		})
		entries.push(entry)
	}
	return entries
}

/** Only the entries that `steps` add to `base`, so a fixture can name its prefix and give its tail. */
export const tailOf = (base: readonly LogEntry[], steps: readonly Step[]): LogEntry[] =>
	buildLog(steps, base).slice(base.length)

function unsignedFor(step: Step, entries: readonly LogEntry[]): UnsignedEntry {
	const last = entries[entries.length - 1]
	const commit = step.commit ?? step.epoch > (last?.epoch ?? 0)
	const envelopes = step.envelopes ?? (commit || ENVELOPED.includes(step.kind))
	return {
		space_id: step.spaceId ?? FIX.spaceId,
		n: step.n ?? entries.length,
		prev_hash: step.prevHash ?? (last === undefined ? GENESIS_PREV_HASH : toHex(entryHash(last))),
		author: accountOf(step.by),
		kind: step.kind,
		body: step.body,
		epoch: step.epoch,
		...(commit ? { key_commit: commitOf(step.epoch) } : {}),
		...(envelopes ? { envelopes_hash: toHex(envelopesHash(envelopesFor(step.epoch))) } : {}),
	}
}

/** The key commitment of an epoch, from the fixed space and index keys of that epoch. */
export function commitOf(epoch: number): string {
	return toHex(
		keyCommit({
			spaceId: fromHex(FIX.spaceId),
			epoch,
			spaceKey: fixed(`space key ${epoch}`, 32),
			indexKey: fixed(`index key ${epoch}`, 32),
		}),
	)
}
