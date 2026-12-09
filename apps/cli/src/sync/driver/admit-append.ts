import { authorEntry, type Envelope, type JsonObject } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import { relayError } from "../relay/failure"
import { pullCycle } from "./cycle"
import { isRelayRefusal } from "./fail"
import type { InviteRecord, Verified } from "./invite-records"
import { loadSpace } from "./load"
import { depsOf, type Session } from "./session"
import { authorOf } from "./shared"

/** The `add` the log accepted: its number and the envelopes it travels with (ADR 0004, decision 2). */
export type Appended = { readonly n: number; readonly envelopes: readonly Envelope[] }

/**
 * Writes the `add` from the replayed state and posts it. The role and history are the invite record's (ADR 0010, decision 6).
 * A `409 not-head` means another admin wrote first, so the log is read again and the `add` is written once more.
 */
export async function appendAdd(
	session: Session,
	invite: InviteRecord,
	verified: Verified,
	retried: boolean,
): Promise<Appended | AppError> {
	const loaded = await loadSpace(session.db, invite.spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	const body: JsonObject = {
		account_id: verified.accountId,
		public_keys: { x25519: verified.publicKeys.x25519, ed25519: verified.publicKeys.ed25519 },
		role: invite.role,
		history: invite.history,
	}
	const authored = await authorEntry({
		state: loaded.state.logState,
		author: authorOf(session.keys),
		kind: "add",
		body,
		epochKeys: loaded.state.keys,
		random: session.random,
	})
	if (!authored.ok) {
		return fail("sync_entry_refused", {
			message: `The space's membership log refused the add: ${authored.problem}.`,
		})
	}
	const reply = await session.relay.appendLog(invite.spaceId, authored.entry, authored.envelopes)
	if (reply.ok) return { n: reply.body.n, envelopes: authored.envelopes }
	if (!retried && isRelayRefusal(reply, 409, "not-head")) {
		const again = await pullCycle(session)
		if (isAppError(again)) return again
		return appendAdd(session, invite, verified, true)
	}
	return relayError(reply)
}
