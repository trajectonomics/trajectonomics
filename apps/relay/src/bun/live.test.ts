import { afterAll, expect, test } from "bun:test"
import { entryHash, makeIdentity, signDeletionNotice } from "@trajectonomics/sync-core"
import { counterRandom } from "../core/test-people"
import { openLive } from "./test-api"
import { LONG, liveUrl, startWorld } from "./test-live"
import { addMember } from "./test-membership"
import { rawHead, requestText, upgradeHeaders } from "./test-raw"
import { removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

test(
	"the upgrade answers 101 with the space's Sync-Generation, the same one the log answers",
	async () => {
		const world = await startWorld()
		try {
			const token = await world.token("acc-ana")
			const log = await world.ana.call("GET", `/v1/spaces/${world.space.id}/log`)
			const upgraded = await rawHead(
				world.relay.port,
				requestText("GET", world.path, world.relay.port, upgradeHeaders(token)),
			)
			expect(upgraded.status).toBe(101)
			expect(upgraded.headers.get("sync-generation")).not.toBeNull()
			expect(upgraded.headers.get("sync-generation")).toBe(log.headers.get("sync-generation"))
		} finally {
			await world.close()
		}
	},
	LONG,
)

test(
	"the upgrade is refused with 401 without a token, 404 for a stranger, and 403 for an emergency member",
	async () => {
		const world = await startWorld()
		try {
			const cara = makeIdentity(counterRandom("live cara device"))
			const caraToken = await world.token("acc-cara")
			const port = world.relay.port
			const attempt = (token?: string) =>
				rawHead(port, requestText("GET", world.path, port, upgradeHeaders(token)))
			expect((await attempt()).status).toBe(401)
			expect((await attempt(caraToken)).status).toBe(404)
			await addMember(
				world.ana,
				world.space,
				world.owner,
				{ account: "acc-cara", identity: cara },
				"emergency",
				world.random,
			)
			expect((await attempt(caraToken)).status).toBe(403)
		} finally {
			await world.close()
		}
	},
	LONG,
)

test(
	"a log append sends {n} to the owner's open socket",
	async () => {
		const world = await startWorld()
		try {
			const live = await openLive(liveUrl(world), await world.token("acc-ana"))
			await addMember(
				world.ana,
				world.space,
				world.owner,
				{ account: "acc-ben", identity: makeIdentity(counterRandom("live ben device")) },
				"writer",
				world.random,
			)
			expect(JSON.parse(await live.next())).toEqual({ n: 1 })
			live.close()
		} finally {
			await world.close()
		}
	},
	LONG,
)

test(
	"deleting the space closes every open socket with 4410",
	async () => {
		const world = await startWorld()
		try {
			const ben = makeIdentity(counterRandom("live ben device"))
			const add = await addMember(
				world.ana,
				world.space,
				world.owner,
				{ account: "acc-ben", identity: ben },
				"writer",
				world.random,
			)
			const anaLive = await openLive(liveUrl(world), await world.token("acc-ana"))
			const benLive = await openLive(liveUrl(world), await world.token("acc-ben"))
			const notice = signDeletionNotice({
				spaceId: world.space.bytes,
				logHead: entryHash(add),
				ed25519Seed: world.identityAna.ed25519Seed,
			})
			expect(
				(await world.ana.call("DELETE", `/v1/spaces/${world.space.id}`, { notice })).status,
			).toBe(200)
			expect(await anaLive.closed).toBe(4410)
			expect(await benLive.closed).toBe(4410)
		} finally {
			await world.close()
		}
	},
	LONG,
)
