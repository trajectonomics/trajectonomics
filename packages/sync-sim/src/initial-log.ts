import {
	type Envelope,
	entryHash,
	envelopesHash,
	GENESIS_PREV_HASH,
	type JsonObject,
	keyCommit,
	type LogEntry,
	type Role,
	SEALED_BYTES,
	signEntry,
	toHex,
	type UnsignedEntry,
} from "@trajectonomics/sync-core"
import { SALT } from "./constants"
import type { Account } from "./identities"
import type { Keyring } from "./keys"
import { bytesFrom, stream } from "./random"

/** A member of a space at genesis: the owner first, then the others in account order. */
export type Member = { readonly account: number; readonly role: Role }

/** A space's log: each entry, and the one envelope it carries, in order (the envelopes its `envelopes_hash` covers). */
export type SpaceLog = { readonly log: LogEntry[]; readonly envelopes: Envelope[][] }

/**
 * A space's signed membership log: the genesis entry the owner signs, then one `add` per other
 * member, all in epoch 1 (ADR 0004). Each entry is signed by its author's key and chained to the one
 * before it. A device that has never replayed the log must not depend on these bytes beyond what the
 * replay checks, so the envelopes are model bytes derived from the seed.
 */
export function buildSpaceLog(input: {
	readonly seed: number
	readonly space: number
	readonly members: readonly Member[]
	readonly accounts: readonly Account[]
	readonly keyring: Keyring
}): SpaceLog {
	const log: LogEntry[] = []
	const envelopes: Envelope[][] = []
	for (const [index, member] of input.members.entries()) {
		const account = input.accounts[member.account] as Account
		const owner = input.accounts[input.members[0]?.account ?? 0] as Account
		const kind = index === 0 ? "genesis" : "add"
		const built = entryFor({ ...input, entries: log, kind, account, owner, role: member.role })
		log.push(built.entry)
		envelopes.push([built.envelope])
	}
	return { log, envelopes }
}

function entryFor(input: {
	readonly seed: number
	readonly space: number
	readonly entries: readonly LogEntry[]
	readonly kind: "genesis" | "add"
	readonly account: Account
	readonly owner: Account
	readonly role: Role
	readonly keyring: Keyring
}): { readonly entry: LogEntry; readonly envelope: Envelope } {
	const genesis = input.kind === "genesis"
	const last = input.entries.at(-1)
	const body: JsonObject = genesis
		? { account_id: input.account.id, public_keys: input.account.publicKeys }
		: {
				account_id: input.account.id,
				public_keys: input.account.publicKeys,
				role: input.role,
				history: "all",
			}
	const spaceId = input.keyring.spaceId(input.space)
	const envelope = envelopeFor(input)
	const unsigned: UnsignedEntry = {
		space_id: toHex(spaceId),
		n: input.entries.length,
		prev_hash: last === undefined ? GENESIS_PREV_HASH : toHex(entryHash(last)),
		author: input.owner.id,
		kind: input.kind,
		body,
		epoch: 1,
		...(genesis
			? {
					key_commit: toHex(
						keyCommit({
							spaceId,
							epoch: 1,
							spaceKey: input.keyring.spaceKey(input.space, 1),
							indexKey: input.keyring.indexKey(input.space),
						}),
					),
				}
			: {}),
		envelopes_hash: toHex(envelopesHash([envelope])),
	}
	return { entry: signEntry({ entry: unsigned, ed25519Seed: input.owner.ed25519 }), envelope }
}

function envelopeFor(input: {
	readonly seed: number
	readonly space: number
	readonly account: Account
}): Envelope {
	const rng = stream(input.seed, SALT.envelope + input.space * 1000 + input.account.index)
	return { recipient: input.account.id, epoch: 1, sealed: bytesFrom(rng, SEALED_BYTES) }
}
