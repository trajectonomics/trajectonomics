import type { Journey } from "./journey"
import { expectNoProblem, expectSame, RECORD_ID, twoPhones } from "./steps"
import { expectRecordIds, newRecordsSql } from "./steps-records"
import {
	accountGeneration,
	expectFewerChanges,
	expectNewGeneration,
	expectSameAccountGeneration,
	generationsSeen,
	relayChangeCount,
	theSpaceId,
} from "./steps-restore"
import { expectIdle, expectNoneHeld, settleBoth } from "./steps-sync"

/** Records A adds after the backup, which the restored space no longer has. */
const BEFORE = ["rec_s1", "rec_s2", "rec_s3"]

/** A record B adds after the backup, which the restored space no longer has either. */
const AFTER = ["rec_s4"]

/**
 * One space's storage comes back from an older backup, inside the hosted relay (the self-hosted relay restores
 * only whole databases, so this runs on `durable` alone). The space forgets records the phones hold, so the phones
 * must not read them as deleted: they push them again, both converge, and a new phone gets every record from the
 * restored relay (root ADR 0002, decision 11). The journey proves the swap itself: read directly, the relay holds
 * fewer changes after the restore than before it, A's replies carry a generation it never saw, and the account
 * generation `GET /v1/me` reports does not move, because the account was not restored. With `restore` a no-op the
 * change count and the generation would stand still, and this journey would fail.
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
		const spaceId = await theSpaceId(world)
		const changesBefore = await relayChangeCount(world, spaceId)
		const accountBefore = await accountGeneration(world)
		const generationsBefore = generationsSeen(a)
		await world.relay.restore(backup, { kind: "space", spaceId })
		expectFewerChanges(changesBefore, await relayChangeCount(world, spaceId))
		expectSameAccountGeneration(accountBefore, await accountGeneration(world))
		const settled = await settleBoth(a, b, 2)
		expectNoneHeld(settled.runs)
		expectIdle(settled.a, "A")
		expectIdle(settled.b, "B")
		expectNewGeneration(a, generationsBefore)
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
