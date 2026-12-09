import type { World } from "../../src/world"
import type { Journey } from "./journey"
import { expectNoProblem, expectSame, RECORD_ID, twoPhones } from "./steps"
import { expectRecordIds, newRecordsSql } from "./steps-records"
import { expectIdle, expectNoneHeld, settleBoth } from "./steps-sync"

/** Records A adds after the backup, which the restored space no longer has. */
const BEFORE = ["rec_s1", "rec_s2", "rec_s3"]

/** A record B adds after the backup, which the restored space no longer has either. */
const AFTER = ["rec_s4"]

/**
 * One space's storage comes back from an older backup, inside the hosted relay (the self-hosted relay restores
 * only whole databases, so this runs on `durable` alone). The space forgets records the phones hold, so the phones
 * must not read them as deleted: they push them again, both converge, and a new phone gets every record from the
 * restored relay (root ADR 0002, decision 11).
 */
export const oneSpaceRestore: Journey = {
	name: "one-space-restore",
	relays: ["durable"],
	async run(world) {
		const { a, b } = await twoPhones(world)
		const backup = await world.relay.takeBackup()
		await a.phone.sql(newRecordsSql(world, BEFORE, "Before the restore"))
		expectNoProblem(await a.phone.sync(), "A")
		expectNoProblem(await b.phone.sync(), "B")
		expectRecordIds(b, [RECORD_ID, ...BEFORE])
		await b.phone.sql(newRecordsSql(world, AFTER, "After the restore"))
		expectNoProblem(await b.phone.sync(), "B")
		const spaceId = await spaceIdOf(world)
		await world.relay.restore(backup, { kind: "space", spaceId })
		const settled = await settleBoth(a, b, 2)
		expectNoneHeld(settled.runs)
		expectIdle(settled.a, "A")
		expectIdle(settled.b, "B")
		const every = [RECORD_ID, ...BEFORE, ...AFTER]
		expectRecordIds(a, every)
		expectRecordIds(b, every)
		expectSame(a, b)
		const d = world.phone("d")
		await d.phone.addPhone(d.relayUrl, world.token, { password: world.password })
		expectNoProblem(await d.phone.sync(), "D")
		expectSame(a, d)
	},
}

/** The world's one space, from `GET /v1/me` under the world's token: its id and nothing else is read. */
async function spaceIdOf(world: World): Promise<string> {
	const response = await fetch(`${world.relay.url}/v1/me`, {
		headers: { authorization: `Bearer ${world.token}` },
	})
	if (!response.ok) throw new Error(`GET /v1/me answered ${response.status}`)
	const body = (await response.json()) as { spaces?: readonly { space_id?: unknown }[] }
	const [space] = body.spaces ?? []
	if (typeof space?.space_id !== "string") throw new Error("GET /v1/me lists no space")
	return space.space_id
}
