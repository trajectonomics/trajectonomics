import { expect } from "bun:test"
import { copyFileSync, existsSync } from "node:fs"
import { join } from "node:path"
import type { PhoneSetup } from "../../src/finish"
import type { Journey } from "./journey"
import { expectNoProblem, expectSame, RECORD_ID, syncBoth, twoPhones } from "./steps"
import { expectRecordIds, newRecordsSql } from "./steps-records"

/** What a backup of a phone holds: its database and the journal beside it. A keystore is never in a backup. */
const BACKED_UP = ["moojot.sqlite3", "moojot.sqlite3-wal", "moojot.sqlite3-shm"]

/** A phone restored from another phone's Android backup gets its own device id before it pushes (issue, #1383). */
export const clonedInstall: Journey = {
	name: "cloned-install",
	async run(world) {
		const { a, b } = await twoPhones(world)
		const c = world.phone("c")
		copyBackup(a, c)
		const restored = await c.phone.status()
		expect(restored.state).toBe("needs-setup")
		expect(restored.reason).toBe("restored-copy")
		expect(await c.phone.deviceId()).toBeNull()
		await c.phone.addPhone(c.relayUrl, world.token, { password: world.password })
		expect(pushesOf(c)).toEqual([])
		expectNoProblem(await c.phone.sync(), "C")
		const id = await c.phone.deviceId()
		expect(id).not.toBeNull()
		expect(id).not.toBe(await a.phone.deviceId())
		expect(id).not.toBe(await b.phone.deviceId())
		await c.phone.sql(newRecordsSql(world, ["rec_clone"], "Clone"))
		expectNoProblem(await c.phone.sync(), "C")
		await syncBoth(a, b)
		expectRecordIds(a, [RECORD_ID, "rec_clone"])
		expectRecordIds(b, [RECORD_ID, "rec_clone"])
		expectSame(a, c)
		expectSame(a, b)
	},
}

/** Copies A's database and its journal into C's directory, and nothing else: the keystore stays behind. */
function copyBackup(from: PhoneSetup, to: PhoneSetup): void {
	for (const name of BACKED_UP) {
		const source = join(from.phone.dir, name)
		if (existsSync(source)) copyFileSync(source, join(to.phone.dir, name))
	}
}

/** The paths of the push requests a phone's proxy recorded. */
function pushesOf(setup: PhoneSetup): string[] {
	return setup.proxy
		.records()
		.filter((e) => e.method === "POST" && /\/push$/.test(e.path))
		.map((e) => e.path)
}
