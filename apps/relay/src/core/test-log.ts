import {
	type Envelope,
	entryHash,
	envelopesHash,
	GENESIS_PREV_HASH,
	type Kind,
	type LogEntry,
	signEntry,
	toBase64url,
	toHex,
	type UnsignedEntry,
} from "@trajectonomics/sync-core"
import { fixed, person, SPACE_ID, seedOf } from "./test-people"
import type { Step } from "./test-steps"

export * from "./test-steps"

/** A signed entry with the envelopes that travel with it, ready to post. */
export type Built = { readonly entry: LogEntry; readonly envelopes: readonly Envelope[] }

const ENVELOPED: readonly Kind[] = ["genesis", "add", "key-change"]

/** The sealed envelopes a new epoch (or an enveloped kind) carries: one 113-byte value for each recipient, ana by default. */
export function envelopesFor(epoch: number, to: readonly string[] = ["ana"]): Envelope[] {
	return to.map((name) => ({
		recipient: person(name).id,
		epoch,
		sealed: fixed(`sealed ${epoch}`, 113),
	}))
}

/** The key commitment an epoch-starting entry names. The relay checks its shape only. */
const commitOf = (epoch: number): string => toHex(fixed(`commit ${epoch}`, 32))

/** Signs the steps in order, each chained to the entry before it, after `base`. Returns `base` and the new entries. */
export function buildLog(steps: readonly Step[], base: readonly Built[] = []): Built[] {
	const out = [...base]
	for (const step of steps) out.push(buildStep(step, out.at(-1)))
	return out
}

function buildStep(step: Step, last: Built | undefined): Built {
	const previous = last?.entry
	const commit = step.epoch > (previous?.epoch ?? 0)
	const envelopes = commit || ENVELOPED.includes(step.kind) ? envelopesFor(step.epoch, step.to) : []
	const unsigned: UnsignedEntry = {
		space_id: SPACE_ID,
		n: previous === undefined ? 0 : previous.n + 1,
		prev_hash: previous === undefined ? GENESIS_PREV_HASH : toHex(entryHash(previous)),
		author: person(step.by).id,
		kind: step.kind,
		body: step.body,
		epoch: step.epoch,
		...(commit ? { key_commit: commitOf(step.epoch) } : {}),
		...(envelopes.length > 0 ? { envelopes_hash: toHex(envelopesHash(envelopes)) } : {}),
	}
	const entry = signEntry({ entry: unsigned, ed25519Seed: seedOf(step.by) })
	return { entry, envelopes }
}

/** A built entry signed by someone other than its author, to test a forged signature. */
export function forged(built: Built, signer: string): Built {
	const entry = signEntry({ entry: built.entry, ed25519Seed: seedOf(signer) })
	return { entry: { ...built.entry, signature: entry.signature }, envelopes: built.envelopes }
}

/** The body of a log append or a create: the entry, and its envelopes with `sealed` in base64url. */
export function appendBody(built: Built): { entry: LogEntry; envelopes: unknown[] } {
	return {
		entry: built.entry,
		envelopes: built.envelopes.map((envelope) => ({
			recipient: envelope.recipient,
			epoch: envelope.epoch,
			sealed: toBase64url(envelope.sealed),
		})),
	}
}

/** The hash of an entry, as the bytes a change names as its `log_head`. */
export const headBytes = (built: Built): Uint8Array => entryHash(built.entry)
