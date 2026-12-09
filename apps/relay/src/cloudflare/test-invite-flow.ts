import { expect } from "bun:test"
import { inviteIdOf, makeInviteSecret, makeJoinRequest, toHex } from "@trajectonomics/sync-core"
import { expectStatus } from "../bun/test-api"
import { publicKeysOf, type Space } from "../bun/test-sync"
import { counterRandom } from "../core/test-people"
import type { Person } from "./test-relay-people"

/**
 * An invite on a shared space, through the hosted relay: the owner registers it, `joiner` sends a join request made
 * with sync-core, the owner lists that request, and once the owner cancels the invite `joiner` reads `404`.
 */
export async function inviteRoundTrip(owner: Person, space: Space, joiner: Person): Promise<void> {
	const random = counterRandom("worker invites")
	const secret = makeInviteSecret(random)
	const inviteId = toHex(inviteIdOf(secret))
	const registered = await owner.api.call("POST", `/v1/spaces/${space.id}/invites`, {
		invite_id: inviteId,
		role: "reader",
		expires_at: Date.now() + 86_400_000,
	})
	expectStatus(registered, 200, "POST invites")
	const asked = makeJoinRequest({
		secret,
		spaceId: space.id,
		accountId: joiner.account,
		publicKeys: publicKeysOf(joiner.identity),
		name: "Cee",
		random,
	})
	const joinPath = `/v1/spaces/${space.id}/invites/${inviteId}/join`
	expectStatus(await joiner.api.call("POST", joinPath, asked), 200, "POST join")
	const listing = await owner.api.call<{
		invites: { invite_id: string; request: { account_id: string } | null }[]
	}>("GET", `/v1/spaces/${space.id}/invites`)
	expect(listing.body.invites).toEqual([
		expect.objectContaining({
			invite_id: inviteId,
			request: expect.objectContaining({ account_id: joiner.account }),
		}),
	])
	expectStatus(
		await owner.api.call("DELETE", `/v1/spaces/${space.id}/invites/${inviteId}`),
		200,
		"DELETE invite",
	)
	expect((await joiner.api.call("GET", joinPath)).status).toBe(404)
}
