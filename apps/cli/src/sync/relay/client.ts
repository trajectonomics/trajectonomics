import type {
	Envelope,
	InviteCreate,
	InviteListing,
	JoinRequest,
	LogEntry,
	PullResponse,
	PushAccepted,
	PushChange,
	SignedKeyBundle,
} from "@trajectonomics/sync-core"
import { signedBundleSchema } from "../wire-schemas"
import { call, decoderOf } from "./call"
import {
	type CreatedInvite,
	createInvite,
	type Deleted,
	deleteInvite,
	deleteJoin,
	joinInvite,
	joinStatus,
	listInvites,
} from "./invite-calls"
import { appendLog, createSpace, type LogPage, readLog } from "./log-calls"
import {
	type AppendedReply,
	type CreatedReply,
	type MeBody,
	meSchema,
	type VersionReply,
	versionReplySchema,
} from "./replies"
import { refusedBeforeSend } from "./reply"
import { pull, push } from "./space-calls"
import type { RelayReply, Transport } from "./transport"

/** How long one request may take before the relay is reported unreachable (openretire ADR-0095 §1). */
export const REQUEST_TIMEOUT_MS = 20_000

export type RelayClientOptions = {
	/** The relay origin, as `parseRelayOrigin` returns it. */
	readonly origin: string
	/** The bearer token a relay that requires one asks for, or null. */
	readonly token?: string | null
	/** The fetch to use. A test passes its own; the global one is the default. */
	readonly fetcher?: typeof fetch
	/** How long one request may take. */
	readonly timeoutMs?: number
}

/** The calls a device makes to its relay (relay ADR 0001, decision 4; openretire ADR-0095 §1). */
export type RelayClient = {
	/** The caller's account: its generation (null before its keys are put), its bundle and its spaces. */
	me(): Promise<RelayReply<MeBody>>
	/** Puts the signed key bundle, when its version is newer than the stored one or the same bytes. */
	putKeys(bundle: SignedKeyBundle): Promise<RelayReply<VersionReply>>
	/** Creates a space from its signed genesis entry and the envelopes that travel with it. */
	createSpace(entry: LogEntry, envelopes: readonly Envelope[]): Promise<RelayReply<CreatedReply>>
	/** Reads the membership log after entry `after`, one page at a time. */
	readLog(spaceId: string, after?: number): Promise<RelayReply<LogPage>>
	/** Appends one membership entry, when its `prev_hash` is the log's head. */
	appendLog(
		spaceId: string,
		entry: LogEntry,
		envelopes: readonly Envelope[],
	): Promise<RelayReply<AppendedReply>>
	/** Pulls up to `limit` changes after `cursor`. */
	pull(spaceId: string, cursor: number, limit: number): Promise<RelayReply<PullResponse>>
	/** Pushes changes, each against the `base_seq` this device last saw for its record. */
	push(spaceId: string, changes: readonly PushChange[]): Promise<RelayReply<PushAccepted>>
	/** Registers an invite under a space (ADR 0010, decision 4). Only an owner or admin may. */
	createInvite(spaceId: string, body: InviteCreate): Promise<RelayReply<CreatedInvite>>
	/** The open invites of a space, each with the join request that waits on it, if any. */
	listInvites(spaceId: string): Promise<RelayReply<{ readonly invites: readonly InviteListing[] }>>
	/** Declines or cancels an invite. */
	deleteInvite(spaceId: string, inviteId: string): Promise<RelayReply<Deleted>>
	/** Stores this account's join request for an invite. */
	joinInvite(
		spaceId: string,
		inviteId: string,
		request: JoinRequest,
	): Promise<RelayReply<{ readonly status: "pending" }>>
	/** Whether this account's own join request still waits. */
	joinStatus(spaceId: string, inviteId: string): Promise<RelayReply<{ readonly status: "pending" }>>
	/** Clears a pending join request and keeps the invite. */
	deleteJoin(spaceId: string, inviteId: string): Promise<RelayReply<Deleted>>
}

/**
 * A client for one relay. Every body is validated before it is sent, and every reply is decoded before it
 * is returned: a body the relay sends that does not match the protocol is a refusal, never a value.
 */
export function relayClient(options: RelayClientOptions): RelayClient {
	const transport: Transport = {
		origin: options.origin,
		token: options.token ?? null,
		fetcher: options.fetcher ?? fetch,
		timeoutMs: options.timeoutMs ?? REQUEST_TIMEOUT_MS,
	}
	return {
		me: () => call(transport, "GET", "/v1/me", undefined, decoderOf(meSchema)),
		putKeys: (bundle) =>
			signedBundleSchema.safeParse(bundle).success
				? call(transport, "PUT", "/v1/me/keys", bundle, decoderOf(versionReplySchema))
				: Promise.resolve(refusedBeforeSend({ ok: false, code: "bad-field", field: "bundle" })),
		createSpace: (entry, envelopes) => createSpace(transport, entry, envelopes),
		readLog: (spaceId, after) => readLog(transport, spaceId, after),
		appendLog: (spaceId, entry, envelopes) => appendLog(transport, spaceId, entry, envelopes),
		pull: (spaceId, cursor, limit) => pull(transport, spaceId, cursor, limit),
		push: (spaceId, changes) => push(transport, spaceId, changes),
		createInvite: (spaceId, body) => createInvite(transport, spaceId, body),
		listInvites: (spaceId) => listInvites(transport, spaceId),
		deleteInvite: (spaceId, inviteId) => deleteInvite(transport, spaceId, inviteId),
		joinInvite: (spaceId, inviteId, request) => joinInvite(transport, spaceId, inviteId, request),
		joinStatus: (spaceId, inviteId) => joinStatus(transport, spaceId, inviteId),
		deleteJoin: (spaceId, inviteId) => deleteJoin(transport, spaceId, inviteId),
	}
}
