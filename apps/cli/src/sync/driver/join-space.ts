import {
	DEFAULT_RELAY,
	type InviteLink,
	inviteIdOf,
	makeJoinRequest,
	parseInviteLink,
	safetyCode,
	toBase64url,
	toHex,
} from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import { relayError } from "../relay/failure"
import { parseRelayOrigin } from "../relay/origin"
import { writeJoin } from "../store/joins"
import type { Session } from "./session"
import { nameOf } from "./share-names"
import { identityOf } from "./shared"

/** The answer to `sync join-space`: the space, the request's state, and the safety code this account reads out (ADR 0010, decision 3). */
export type JoinAsked = {
	readonly spaceId: string
	readonly status: "pending"
	readonly safetyCode: string
}

/**
 * Asks to join a space from its invite link (ADR 0010, decisions 2 and 3). The link's relay must be this device's relay, or
 * nothing is sent: a device never sends its sign-in to a relay a link names. The request carries a MAC keyed by the link's
 * secret and a card with the name; the join is remembered so `accept` can check the space's log.
 */
export async function askToJoin(
	session: Session,
	input: { readonly link: string; readonly myName: string },
): Promise<JoinAsked | AppError> {
	const link = readLink(input.link)
	if (isAppError(link)) return link
	const origin = parseRelayOrigin(link.relay ?? DEFAULT_RELAY)
	if (isAppError(origin)) return fail("sync_link_invalid")
	if (origin !== session.keys.relay) {
		return fail("sync_relay_mismatch", {
			message: `The invite is for ${origin}, but this device syncs with ${session.keys.relay}. Nothing was sent.`,
		})
	}
	const name = nameOf(input.myName)
	if (name === undefined) return fail("sync_bad_name")
	const identity = identityOf(session.keys)
	const publicKeys = {
		x25519: toHex(identity.x25519Public),
		ed25519: toHex(identity.ed25519Public),
	}
	const inviteId = toHex(inviteIdOf(link.secret))
	const request = makeJoinRequest({
		secret: link.secret,
		spaceId: link.spaceId,
		accountId: session.keys.accountId,
		publicKeys,
		name,
		random: session.random,
	})
	const sent = await session.relay.joinInvite(link.spaceId, inviteId, request)
	if (!sent.ok) return relayError(sent)
	writeJoin(session.db, {
		spaceId: link.spaceId,
		inviteId,
		genesis: toBase64url(link.genesisHash),
		inviter: link.inviter,
		requestedAt: session.now(),
	})
	return {
		spaceId: link.spaceId,
		status: "pending",
		safetyCode: safetyCode({ x25519: identity.x25519Public, ed25519: identity.ed25519Public }),
	}
}

/** The link as a device reads it, or `sync_link_invalid` when it is not one (ADR 0010, decision 2). */
function readLink(text: string): InviteLink | AppError {
	try {
		return parseInviteLink(text)
	} catch {
		return fail("sync_link_invalid")
	}
}
