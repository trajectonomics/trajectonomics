import type {
	DeletionNotice,
	Envelope,
	InviteListing,
	LogEntry,
	LogState,
	PendingRequest,
	Role,
	SignedKeyBundle,
} from "@trajectonomics/sync-core"

/** Lowercase hex: a space id, a log head, a generation. */
export type Hex = string

/** A change as the store keeps it: binary fields as the wire sends them (base64url), except `log_head`, which is hex. */
export type StoredChange = {
	readonly seq: number
	readonly blind_id: string
	readonly epoch: number
	readonly author: string
	readonly log_head: Hex
	readonly ciphertext: Uint8Array
	readonly signature: Uint8Array
	readonly cause?: number | "restore"
	readonly received_at: number
}

export type HistoryChange = StoredChange & {
	readonly history_id: number
	readonly replaced_at: number
}

export type SpaceMeta = {
	readonly space_id: Hex
	readonly generation: Hex
	/** The last `seq` assigned: 0 at creation. */
	readonly seq: number
	/** The ciphertext bytes of the current changes and of the history. */
	readonly bytes: number
	/** The membership state that replaying the log leaves. */
	readonly state: LogState
	readonly created_at: number
}

export type Tombstone =
	| { readonly kind: "deleted"; readonly at: number; readonly notice: DeletionNotice | null }
	| { readonly kind: "lapsed"; readonly at: number }

/** An envelope as the store keeps it: the entry it came with, and the sealed bytes. */
export type StoredEnvelope = {
	readonly n: number
	readonly recipient: string
	readonly epoch: number
	readonly sealed: Uint8Array
}

export type AccountRecord = {
	readonly generation: Hex
	readonly bundle: SignedKeyBundle | null
	readonly keys_held: boolean
}

/** One space's data. Number ranges are inclusive at both ends, except those that take `after` or `cursor`, which are exclusive. */
export interface SpaceStore {
	meta(): SpaceMeta | undefined
	tombstone(): Tombstone | undefined
	create(meta: SpaceMeta, genesis: LogEntry, envelopes: readonly Envelope[]): void
	/** Entries with `n > afterN`, ascending, at most `limit`. */
	logEntries(afterN: number, limit: number): LogEntry[]
	/** The `n` of the entry whose hash is `head`, or `undefined` when the log holds none. */
	headN(head: Hex): number | undefined
	/** The envelopes for `recipient` whose entry has `fromN <= n <= toN`. */
	envelopesOf(recipient: string, fromN: number, toN: number): StoredEnvelope[]
	appendLog(entry: LogEntry, envelopes: readonly Envelope[], state: LogState): void
	/** Drops every envelope addressed to `recipient`, in any entry: a member taken off the list keeps none. */
	dropEnvelopes(recipient: string): void
	current(blindId: string): StoredChange | undefined
	/** Current changes with `seq > cursor`, ascending, at most `limit`. */
	changesAfter(cursor: number, limit: number): StoredChange[]
	/** Replaces the current change of each `blind_id` (the old one moves to history at `now`), sets `seq` to the last one, and adds the bytes. */
	writeChanges(changes: readonly StoredChange[], now: number): void
	/** History with `replaced_at > since` and `history_id > cursor`, by `history_id`, at most `limit`. */
	history(since: number, cursor: number, limit: number): HistoryChange[]
	/** One author's buckets with `minute >= fromMinute`, ascending. */
	rateBuckets(author: string, fromMinute: number): { minute: number; count: number }[]
	addRate(author: string, minute: number, count: number): void
	setGeneration(generation: Hex): void
	/** Drops changes, history, envelopes, rate buckets and invites, sets the tombstone and the bytes to 0. The log stays. */
	deleteSpace(tombstone: Tombstone): void
	/** Drops the log entries. A deleted tombstone's notice becomes `null`. */
	dropLog(): void
	/** Drops history replaced before `historyBefore` (and its bytes) and rate buckets before `rateBeforeMinute`. */
	prune(input: { historyBefore: number; rateBeforeMinute: number }): void
	/** The unexpired invites (`expires_at > now`), ascending by `invite_id`, each with its join request or `null`. */
	invites(now: number): InviteListing[]
	/** The invite with this id, expired or not, or `undefined`. */
	invite(inviteId: Hex): InviteListing | undefined
	/** Stores a new invite with no join request. The core checks that the id is free and that the space has room. */
	putInvite(invite: InviteListing): void
	/** Drops an invite and its join request. */
	deleteInvite(inviteId: Hex): void
	/** Stores the join request that uses an invite. */
	setJoinRequest(inviteId: Hex, request: PendingRequest): void
	/** Drops an invite's join request and keeps the invite, so another request can be sent. */
	clearJoinRequest(inviteId: Hex): void
	/** Drops every invite whose join request names this account: an `add` for it has used them up. */
	dropInvitesOf(accountId: string): void
	/** Drops every invite that expired at or before `now`, with its join request. */
	dropExpiredInvites(now: number): void
}

export interface AccountStore {
	get(): AccountRecord | undefined
	/** Creates the record when missing (with `generationIfNew`), then stores the bundle and clears `keys_held`. */
	putBundle(bundle: SignedKeyBundle, generationIfNew: Hex): void
	restored(generation: Hex): void
	spaces(): { space_id: Hex; role: Role }[]
	setMembership(spaceId: Hex, role: Role | null): void
}

export interface Storage {
	space(spaceId: Hex): SpaceStore
	account(accountId: string): AccountStore
	spaceIds(): Hex[]
	accountIds(): string[]
}
