import type { Journey } from "./journey"
import { expectNoProblem, expectSame, RECORD_ID, twoPhones } from "./steps"
import { expectRecordIds, newRecordsSql } from "./steps-records"
import {
	accountGeneration,
	expectFewerChanges,
	expectNewAccountGeneration,
	expectNewGeneration,
	generationsSeen,
	relayChangeCount,
	theSpaceId,
} from "./steps-restore"
import { expectIdle, expectNoneHeld, settleBoth } from "./steps-sync"

/** Records A adds after the backup, which the restored relay no longer has. */
const BEFORE = ["rec_r1", "rec_r2", "rec_r3"]

/** A record B adds after the backup, which the restored relay no longer has either. */
const AFTER = ["rec_r4"]

/**
 * The relay's storage comes back from an older backup. It forgets records the phones hold, so the phones must not
 * read them as deleted: they push them again, both converge, and a new phone gets every record from the restored
 * relay (#954; root ADR 0002, decision 11). On the self-hosted relay this restores the whole database; on the
 * hosted relay it restores every object's files and marks each one restored. The one-space form is
 * `one-space-restore`. The journey proves the swap itself: read directly, the relay holds fewer changes after the
 * restore than before it, and A's replies carry a generation it never saw. With `restore` a no-op both would stand
 * still, and this journey would fail.
 */
export const relayRestore: Journey = {
	name: "relay-restore",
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
		const accountBefore = world.relay.kind === "durable" ? await accountGeneration(world) : null
		const generationsBefore = generationsSeen(a)
		await world.relay.restore(backup, { kind: "all" })
		expectFewerChanges(changesBefore, await relayChangeCount(world, spaceId))
		if (world.relay.kind === "durable")
			expectNewAccountGeneration(accountBefore, await accountGeneration(world))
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
