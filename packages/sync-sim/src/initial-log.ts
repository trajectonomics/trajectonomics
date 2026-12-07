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
import type { Keyring } from "./keys"
import { bytesFrom, stream } from "./random"

/** A member of a space at genesis: the owner first, then the others in account order. */
export type Member = { readonly account: number; readonly role: Role }

/**
 * A space's signed membership log: the genesis entry the owner signs, then one `add` per other
 * member, all in epoch 1 (ADR 0004). Each entry is signed by its author's key at generation 0 and
 * chained to the one before it. The envelopes are model bytes derived from the seed.
 */
export function buildSpaceLog(input: {
	readonly seed: number
	readonly space: number
	readonly members: readonly Member[]
	readonly keyring: Keyring
}): LogEntry[] {
	const entries: LogEntry[] = []
	for (const [index, member] of input.members.entries()) {
		const kind = index === 0 ? "genesis" : "add"
		entries.push(entryFor({ ...input, entries, kind, account: member.account, role: member.role }))
	}
	return entries
}

function entryFor(input: {
	readonly seed: number
	readonly space: number
	readonly entries: readonly LogEntry[]
	readonly kind: "genesis" | "add"
	readonly account: number
	readonly members: readonly Member[]
	readonly role: Role
	readonly keyring: Keyring
}): LogEntry {
	const genesis = input.kind === "genesis"
	const owner = input.members[0]?.account ?? 0
	const keys = input.keyring.account(input.account, 0)
	const last = input.entries.at(-1)
	const body: JsonObject = genesis
		? { account_id: accountId(input.account), public_keys: keys.publicKeys }
		: {
				account_id: accountId(input.account),
				public_keys: keys.publicKeys,
				role: input.role,
				history: "all",
			}
	const spaceId = input.keyring.spaceId(input.space)
	const unsigned: UnsignedEntry = {
		space_id: toHex(spaceId),
		n: input.entries.length,
		prev_hash: last === undefined ? GENESIS_PREV_HASH : toHex(entryHash(last)),
		author: accountId(owner),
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
		envelopes_hash: toHex(envelopesHash([envelopeFor(input)])),
	}
	return signEntry({ entry: unsigned, ed25519Seed: input.keyring.account(owner, 0).seed })
}

const accountId = (index: number): string => `acc-${index}`

function envelopeFor(input: {
	readonly seed: number
	readonly space: number
	readonly account: number
}): Envelope {
	const rng = stream(input.seed, SALT.envelope + input.space * 1000 + input.account)
	return { recipient: accountId(input.account), epoch: 1, sealed: bytesFrom(rng, SEALED_BYTES) }
}
