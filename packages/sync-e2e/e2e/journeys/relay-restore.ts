import { join } from "node:path"
import { makeTempDir } from "../../src/temp"
import type { Journey } from "./journey"
import { expectNoProblem, expectSame, RECORD_ID, twoPhones } from "./steps"
import { expectRecordIds, newRecordsSql } from "./steps-records"
import { expectIdle, expectNoneHeld, settleBoth } from "./steps-sync"

/** Records A adds after the backup, which the restored relay no longer has. */
const BEFORE = ["rec_r1", "rec_r2", "rec_r3"]

/** A record B adds after the backup, which the restored relay no longer has either. */
const AFTER = ["rec_r4"]

/**
 * The relay's storage comes back from an older backup. It forgets records the phones hold, so the phones must not
 * read them as deleted: they push them again, both converge, and a new phone gets every record from the restored
 * relay (#954; root ADR 0002, decision 11). The self-hosted relay restores whole databases, so this is the SQLite form
 * of the issue's restore; the one-space form comes with the Durable Object relay.
 */
export const relayRestore: Journey = {
	name: "relay-restore",
	async run(world) {
		const { a, b } = await twoPhones(world)
		const backup = join(makeTempDir("backup"), "relay.backup")
		await world.relay.backup(backup)
		await a.phone.sql(newRecordsSql(world, BEFORE, "Before the restore"))
		expectNoProblem(await a.phone.sync(), "A")
		expectNoProblem(await b.phone.sync(), "B")
		expectRecordIds(b, [RECORD_ID, ...BEFORE])
		await b.phone.sql(newRecordsSql(world, AFTER, "After the restore"))
		expectNoProblem(await b.phone.sync(), "B")
		await world.relay.stop()
		await world.relay.restore(backup)
		await world.relay.restart()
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
