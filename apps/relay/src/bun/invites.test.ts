import { afterAll, expect, test } from "bun:test"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import {
	authorEntry,
	checkJoinRequest,
	inviteIdOf,
	makeAccountRootKey,
	makeIdentity,
	makeInviteSecret,
	makeJoinRequest,
	type PendingRequest,
	replayLog,
	toHex,
	validateInvitesResponse,
} from "@trajectonomics/sync-core"
import { counterRandom } from "../core/test-people"
import { startRelay } from "./server"
import { apiAt } from "./test-api"
import { startTestIssuer } from "./test-jwks"
import { appendEntry } from "./test-membership"
import { AUDIENCE, platformConfig } from "./test-platform"
import { bundleFor, createSpace, publicKeysOf, wireEnvelopes } from "./test-sync"
import { makeTempDir, removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

const DAY = 86_400_000
const LONG = 30_000
/** The name the invitee's card seals. It must never reach the disk in plaintext. */
const MARKER = "Ben Marker 1357"

type Listing = {
	readonly invites: { readonly invite_id: string; readonly request: PendingRequest | null }[]
}

/** The database files a relay writes, as they stand on disk. */
function diskOf(dir: string): Buffer[] {
	return ["relay.sqlite", "relay.sqlite-wal", "relay.sqlite-shm"]
		.map((name) => join(dir, name))
		.filter((path) => existsSync(path))
		.map((path) => readFileSync(path))
}

test(
	"platform mode: an owner invites a second account, which joins and is added; a third account is refused",
	async () => {
		const issuer = await startTestIssuer()
		const dir = makeTempDir()
		const relay = await startRelay(platformConfig(issuer.issuer, dir))
		try {
			const ana = apiAt(relay.url, await issuer.sign("acc-ana", { audience: AUDIENCE }))
			const ben = apiAt(relay.url, await issuer.sign("acc-ben", { audience: AUDIENCE }))
			const cy = apiAt(relay.url, await issuer.sign("acc-cy", { audience: AUDIENCE }))
			const random = counterRandom("invite flow")
			const identityAna = makeIdentity(counterRandom("ana device"))
			const identityBen = makeIdentity(counterRandom("ben device"))
			const identityCy = makeIdentity(counterRandom("cy device"))
			const ark = makeAccountRootKey(counterRandom("ana ark"))
			const keys = await ana.call(
				"PUT",
				"/v1/me/keys",
				bundleFor(identityAna, "acc-ana", ark, random),
			)
			expect(keys.status).toBe(200)
			const space = await createSpace(ana, "acc-ana", identityAna, random)

			const secret = makeInviteSecret(random)
			const inviteId = toHex(inviteIdOf(secret))
			const expiresAt = Date.now() + DAY
			const registered = await ana.call("POST", `/v1/spaces/${space.id}/invites`, {
				invite_id: inviteId,
				role: "writer",
				expires_at: expiresAt,
			})
			expect(registered).toMatchObject({
				status: 200,
				body: { invite_id: inviteId, expires_at: expiresAt },
			})

			const asked = makeJoinRequest({
				secret,
				spaceId: space.id,
				accountId: "acc-ben",
				publicKeys: publicKeysOf(identityBen),
				name: MARKER,
				random,
			})
			const joined = await ben.call(
				"POST",
				`/v1/spaces/${space.id}/invites/${inviteId}/join`,
				asked,
			)
			expect(joined).toMatchObject({ status: 200, body: { status: "pending" } })
			expect(joined.headers.get("sync-generation")).toBeNull()
			expect(diskOf(dir).some((file) => file.indexOf(Buffer.from(asked.card)) > -1)).toBe(true)
			expect(diskOf(dir).every((file) => file.indexOf(Buffer.from(MARKER)) === -1)).toBe(true)

			const listed = await ana.call<Listing>("GET", `/v1/spaces/${space.id}/invites`)
			expect(validateInvitesResponse(listed.body).ok).toBe(true)
			const waiting = listed.body.invites[0]?.request
			if (waiting === null || waiting === undefined) throw new Error("the request is not listed")
			const { received_at: receivedAt, ...joinRequest } = waiting
			expect(receivedAt).toEqual(expect.any(Number))
			expect(checkJoinRequest({ secret, spaceId: space.id, request: joinRequest })).toMatchObject({
				ok: true,
				accountId: "acc-ben",
				name: MARKER,
			})

			const genesis = replayLog([space.genesis], { spaceId: space.id })
			if (!genesis.ok) throw new Error(`the genesis does not replay: ${genesis.problem}`)
			const added = await authorEntry({
				state: genesis.state,
				author: { accountId: "acc-ana", signingSeed: identityAna.ed25519Seed },
				kind: "add",
				body: {
					account_id: "acc-ben",
					history: "all",
					public_keys: publicKeysOf(identityBen),
					role: "writer",
				},
				epochKeys: new Map([[1, { spaceKey: space.spaceKey, indexKey: space.indexKey }]]),
				random,
			})
			if (!added.ok) throw new Error(`the add was refused: ${added.problem}`)
			await appendEntry(ana, space, added.entry, wireEnvelopes(added.envelopes))

			const read = await ben.call<{
				entries: unknown[]
				envelopes: { recipient: string; epoch: number }[]
			}>("GET", `/v1/spaces/${space.id}/log`)
			expect(read.status).toBe(200)
			expect(read.body.entries).toHaveLength(2)
			expect(read.body.envelopes).toEqual([
				expect.objectContaining({ recipient: "acc-ben", epoch: 1 }),
			])
			expect(read.headers.get("sync-generation")).toMatch(/^[0-9a-f]{32}$/)

			expect((await ana.call("GET", `/v1/spaces/${space.id}/invites`)).body).toEqual({
				invites: [],
			})
			const late = makeJoinRequest({
				secret,
				spaceId: space.id,
				accountId: "acc-cy",
				publicKeys: publicKeysOf(identityCy),
				name: "Cy",
				random,
			})
			const refused = await cy.call("POST", `/v1/spaces/${space.id}/invites/${inviteId}/join`, late)
			expect(refused.status).toBe(404)
			expect(refused.headers.get("sync-generation")).toBeNull()
		} finally {
			await relay.stop()
			issuer.stop()
		}
		expect(diskOf(dir).every((file) => file.indexOf(Buffer.from(MARKER)) === -1)).toBe(true)
	},
	LONG,
)
