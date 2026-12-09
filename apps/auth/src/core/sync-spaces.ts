/**
 * The Account page's Sync panel (ADR 0008 §7): each sync space the signed-in person is in, with its
 * members as account IDs and roles only. A relay log replays to the membership here. The relay
 * checked every entry when it accepted it, so this module reads each entry's membership effect and
 * never its signature. It never reads a public key, an envelope or a record, so nothing it returns
 * can hold an encryption key. Pure: the log and the caller's row arrive as arguments.
 */
import { type Entry, isKind, type Members, STEPS } from "./sync-steps"
import { isRecord, SYNC_ROLES, type SyncRole } from "./sync-values"

export { SYNC_ROLES, type SyncRole }

/** One space the relay lists for the caller: a `spaces` row of `GET /v1/me`. */
export type MeSpace = { readonly space_id: string; readonly role: SyncRole }

export type SyncMember = { readonly accountId: string; readonly role: SyncRole }

export type SyncSpace = {
	readonly spaceId: string
	/** The caller's own role in the space. */
	readonly role: SyncRole
	/** The relay has deleted the space; its log may still show who was in it. */
	readonly deleted: boolean
	/** False when the members could not be read, and `members` is then empty. */
	readonly readable: boolean
	/** The owner first, then each role in order, and by account id within a role. */
	readonly members: readonly SyncMember[]
}

/** What `/api/auth/account/sync` answers. `available` says the relay answered for this person. */
export type SyncAnswer = {
	readonly available: boolean
	readonly accountId?: string
	readonly spaces: readonly SyncSpace[]
}

/** The space's members, as the log replays to them, or the reason the space is unreadable. */
export function projectSyncSpace(
	meSpace: MeSpace,
	logEntries: readonly unknown[],
	deleted: boolean,
): SyncSpace {
	const members = replayMembers(meSpace.space_id, logEntries)
	if (members === undefined) return unreadableSyncSpace(meSpace, deleted)
	return {
		spaceId: meSpace.space_id,
		role: meSpace.role,
		deleted,
		readable: true,
		members: sortedMembers(members),
	}
}

/** The space as the panel shows it when its members cannot be read: the caller's own row only. */
export function unreadableSyncSpace(meSpace: MeSpace, deleted: boolean): SyncSpace {
	return { spaceId: meSpace.space_id, role: meSpace.role, deleted, readable: false, members: [] }
}

/**
 * The membership the log replays to, or undefined: an empty log, an entry that is not one of this
 * space's at its own position, a genesis anywhere but first, or an entry a step refuses.
 */
function replayMembers(spaceId: string, logEntries: readonly unknown[]): Members | undefined {
	const members: Members = new Map()
	for (const [index, raw] of logEntries.entries()) {
		const entry = readEntry(raw)
		if (entry === undefined || entry.n !== index || entry.space_id !== spaceId) return undefined
		if ((entry.kind === "genesis") !== (index === 0)) return undefined
		if (!STEPS[entry.kind](members, entry)) return undefined
	}
	return logEntries.length > 0 ? members : undefined
}

/** The fields the replay reads from one raw entry, or undefined when any of them is malformed. */
function readEntry(raw: unknown): Entry | undefined {
	if (!isRecord(raw)) return undefined
	const { n, space_id, kind, author, body } = raw
	if (typeof n !== "number" || !Number.isSafeInteger(n)) return undefined
	if (typeof space_id !== "string" || !isKind(kind)) return undefined
	if (typeof author !== "string" || author === "" || !isRecord(body)) return undefined
	return { n, space_id, kind, author, body }
}

function sortedMembers(members: Members): SyncMember[] {
	return [...members]
		.map(([accountId, role]) => ({ accountId, role }))
		.sort((a, b) => roleRank(a.role) - roleRank(b.role) || compareIds(a.accountId, b.accountId))
}

function roleRank(role: SyncRole): number {
	return SYNC_ROLES.indexOf(role)
}

/** Account ids are ASCII, so code-unit order is the same as UTF-8 order and never depends on a locale. */
function compareIds(a: string, b: string): number {
	if (a === b) return 0
	return a < b ? -1 : 1
}
