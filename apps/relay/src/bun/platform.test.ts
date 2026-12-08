import { afterAll, expect, test } from "bun:test"
import { makeAccountRootKey, makeIdentity } from "@trajectonomics/sync-core"
import { counterRandom } from "../core/test-people"
import { startRelay } from "./server"
import { apiAt, openLive } from "./test-api"
import { startTestIssuer } from "./test-jwks"
import { addMember } from "./test-membership"
import { openChange, openSpaceKeys } from "./test-open"
import { AUDIENCE, platformConfig } from "./test-platform"
import { changeFor, type LogReply, type Plain, type WireChange } from "./test-records"
import { removeMember } from "./test-removal"
import { bundleFor, createSpace } from "./test-sync"
import { makeTempDir, removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

const MARKER = "PLAINTEXT-MARKER-954"
const LONG = 30_000

test(
	"platform mode: an owner adds a writer account, which reads the space with its own token",
	async () => {
		const issuer = await startTestIssuer()
		const relay = await startRelay(platformConfig(issuer.issuer, makeTempDir()))
		try {
			const tokenAna = await issuer.sign("acc-ana", { audience: AUDIENCE })
			const tokenBen = await issuer.sign("acc-ben", { audience: AUDIENCE })
			const ana = apiAt(relay.url, tokenAna)
			const ben = apiAt(relay.url, tokenBen)
			const random = counterRandom("platform draws")
			const identityAna = makeIdentity(counterRandom("ana device"))
			const identityBen = makeIdentity(counterRandom("ben device"))
			const ark = makeAccountRootKey(counterRandom("ana ark"))
			expect(
				(await ana.call("PUT", "/v1/me/keys", bundleFor(identityAna, "acc-ana", ark, random)))
					.status,
			).toBe(200)
			const space = await createSpace(ana, "acc-ana", identityAna, random)
			const plain: Plain = { type: "note", id: "n1", fields: { text: `${MARKER} for ben` } }
			const sealed = changeFor(
				space,
				{ identity: identityAna, account: "acc-ana" },
				plain,
				0,
				random,
			)
			expect(
				(await ana.call("POST", `/v1/spaces/${space.id}/push`, { changes: [sealed.wire] })).status,
			).toBe(200)
			await addMember(
				ana,
				space,
				{ account: "acc-ana", identity: identityAna },
				{ account: "acc-ben", identity: identityBen },
				"writer",
				random,
			)

			const me = await ben.call<{ spaces: { space_id: string; role: string }[] }>("GET", "/v1/me")
			expect(me.body.spaces).toEqual([{ space_id: space.id, role: "writer" }])
			const log = (await ben.call<LogReply>("GET", `/v1/spaces/${space.id}/log`)).body
			const keys = await openSpaceKeys(log, identityBen, "acc-ben", space.bytes)
			const pulled = await ben.call<{ changes: WireChange[] }>(
				"POST",
				`/v1/spaces/${space.id}/pull`,
				{ cursor: 0, limit: 100 },
			)
			expect(
				pulled.body.changes.map(
					(change) => openChange({ bytes: space.bytes, ...keys }, change).fields,
				),
			).toEqual([plain.fields])

			const stranger = apiAt(
				relay.url,
				await issuer.sign("acc-ben", { audience: "https://other.test" }),
			)
			expect((await stranger.call("GET", "/v1/me")).status).toBe(401)
		} finally {
			await relay.stop()
			issuer.stop()
		}
	},
	LONG,
)

test(
	"platform mode: removing a member closes that member's open socket with 4410",
	async () => {
		const issuer = await startTestIssuer()
		const relay = await startRelay(platformConfig(issuer.issuer, makeTempDir()))
		try {
			const tokenAna = await issuer.sign("acc-ana", { audience: AUDIENCE })
			const tokenBen = await issuer.sign("acc-ben", { audience: AUDIENCE })
			const ana = apiAt(relay.url, tokenAna)
			const random = counterRandom("removal draws")
			const identityAna = makeIdentity(counterRandom("removal ana device"))
			const identityBen = makeIdentity(counterRandom("removal ben device"))
			const ark = makeAccountRootKey(counterRandom("removal ana ark"))
			await ana.call("PUT", "/v1/me/keys", bundleFor(identityAna, "acc-ana", ark, random))
			const space = await createSpace(ana, "acc-ana", identityAna, random)
			const owner = { account: "acc-ana", identity: identityAna }
			const add = await addMember(
				ana,
				space,
				owner,
				{ account: "acc-ben", identity: identityBen },
				"writer",
				random,
			)

			const live = await openLive(
				`${relay.url.replace("http", "ws")}/v1/spaces/${space.id}/live`,
				tokenBen,
			)
			await removeMember(ana, space, owner, "acc-ben", add, random)
			expect(await live.closed).toBe(4410)
		} finally {
			await relay.stop()
			issuer.stop()
		}
	},
	LONG,
)

test(
	"platform mode: five concurrent requests at a cold start share one JWKS fetch, and all get 200",
	async () => {
		const issuer = await startTestIssuer()
		const relay = await startRelay(platformConfig(issuer.issuer, makeTempDir()))
		try {
			const tokens = await Promise.all(
				Array.from({ length: 5 }, () => issuer.sign("acc-ana", { audience: AUDIENCE })),
			)
			const answers = await Promise.all(
				tokens.map((token) => apiAt(relay.url, token).call("GET", "/v1/me")),
			)
			expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200, 200, 200])
			expect(issuer.fetches()).toBe(1)
		} finally {
			await relay.stop()
			issuer.stop()
		}
	},
	LONG,
)
