import { afterAll, expect, test } from "bun:test"
import { makeIdentity } from "@trajectonomics/sync-core"
import { counterRandom } from "../core/test-people"
import { openLive } from "./test-api"
import { LONG, liveUrl, startWorld } from "./test-live"
import { addMember } from "./test-membership"
import { changeFor, type Plain } from "./test-records"
import { removeMember } from "./test-removal"
import { removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

test(
	"removing one member closes its socket and leaves another member's open, which a push at the new epoch reaches",
	async () => {
		const world = await startWorld()
		try {
			const ben = makeIdentity(counterRandom("live ben device"))
			const cara = makeIdentity(counterRandom("live cara device"))
			const addBen = await addMember(
				world.ana,
				world.space,
				world.owner,
				{ account: "acc-ben", identity: ben },
				"writer",
				world.random,
			)
			const addCara = await addMember(
				world.ana,
				world.space,
				world.owner,
				{ account: "acc-cara", identity: cara },
				"writer",
				world.random,
				addBen,
			)
			const benLive = await openLive(liveUrl(world), await world.token("acc-ben"))
			const caraLive = await openLive(liveUrl(world), await world.token("acc-cara"))
			await removeMember(world.ana, world.space, world.owner, "acc-ben", addCara, world.random)
			expect(await benLive.closed).toBe(4410)
			expect(JSON.parse(await caraLive.next())).toEqual({ n: 3 })

			const plain: Plain = { type: "note", id: "n1", fields: { text: "after the removal" } }
			const sealed = changeFor(
				world.space,
				{ identity: world.identityAna, account: "acc-ana" },
				plain,
				0,
				world.random,
				2,
			)
			const pushed = await world.ana.call("POST", `/v1/spaces/${world.space.id}/push`, {
				changes: [sealed.wire],
			})
			expect(pushed.status).toBe(200)
			expect(JSON.parse(await caraLive.next())).toEqual({ seq: 1 })
			caraLive.close()
		} finally {
			await world.close()
		}
	},
	LONG,
)
