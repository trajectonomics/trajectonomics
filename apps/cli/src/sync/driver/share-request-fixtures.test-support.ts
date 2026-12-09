import {
	type InviteListing,
	makeJoinRequest,
	type PendingRequest,
	parseInviteLink,
	safetyCode,
} from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { cryptoRandom } from "../random"
import { inviteTo } from "./invite-create"
import type { Session } from "./session"
import { listingOf, ownedRelay, randomKeysHex, reply } from "./share-fixtures.test-support"
import { identityOf, publicKeysHexOf } from "./shared"
import { createSpace } from "./space-create"
import { device } from "./triggers-shared.test-support"

/** The join request a listed invite carries, built from the invite's secret and space. */
export type RequestSource = (made: {
	readonly session: Session
	readonly secret: Uint8Array
	readonly spaceId: string
}) => PendingRequest

/**
 * A summary space this device owns, with one invite made to it (ADR 0010, decision 4). The relay lists the invite with the
 * request `request` builds, so the admit path reads a real listing.
 */
export async function summaryWithInvite(
	request: RequestSource,
): Promise<{ readonly session: Session; readonly inviteId: string }> {
	const listing: { current: InviteListing[] } = { current: [] }
	const session = await device(
		ownedRelay({ listInvites: async () => reply({ invites: listing.current }) }),
	)
	const created = await createSpace(session, {
		kind: "summary",
		name: "Plan",
		myName: "Me",
		summaries: [],
	})
	if (isAppError(created)) throw new Error("the fixture's space did not make")
	const invited = await inviteTo(session, { spaceId: created.spaceId })
	if (isAppError(invited)) throw new Error("the fixture's invite did not make")
	const secret = parseInviteLink(invited.link).secret
	const pending = request({ session, secret, spaceId: created.spaceId })
	listing.current = [listingOf(invited.inviteId, invited.expiresAt, pending)]
	return { session, inviteId: invited.inviteId }
}

/** A join request from an invitee this fixture makes up, as the relay would list it. */
export function inviteeRequest(secret: Uint8Array, spaceId: string): PendingRequest {
	const request = makeJoinRequest({
		secret,
		spaceId,
		accountId: "joiner",
		publicKeys: randomKeysHex(),
		name: "Ann",
		random: cryptoRandom,
	})
	return { ...request, received_at: 1 }
}

/** This device's own account asking to join its own space, with the safety code it reads out (ADR 0004, decision 5). */
export function ownRequest(
	session: Session,
	secret: Uint8Array,
	spaceId: string,
): { readonly request: PendingRequest; readonly code: string } {
	const identity = identityOf(session.keys)
	const request = makeJoinRequest({
		secret,
		spaceId,
		accountId: session.keys.accountId,
		publicKeys: publicKeysHexOf(session.keys),
		name: "Me",
		random: cryptoRandom,
	})
	return {
		request: { ...request, received_at: 1 },
		code: safetyCode({ x25519: identity.x25519Public, ed25519: identity.ed25519Public }),
	}
}
