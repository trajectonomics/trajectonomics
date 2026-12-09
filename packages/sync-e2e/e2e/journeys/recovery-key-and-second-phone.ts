import { expect } from "bun:test"
import { rows } from "../../src/oracle-read"
import type { Journey } from "./journey"
import { expectSame, RECORD_ID, twoPhones } from "./steps"

const RECORDS = "SELECT id, note, amount_satang FROM records ORDER BY id"

/** A turns Sync on and gets a recovery key; B joins with the password and holds exactly A's records. */
export const recoveryKeyAndSecondPhone: Journey = {
	name: "recovery-key-and-second-phone",
	async run(world) {
		const { a, b, seeded } = await twoPhones(world)
		const recordsOfB = rows(b.phone.dbPath, RECORDS)
		expect(recordsOfB).toEqual(rows(a.phone.dbPath, RECORDS))
		expect(recordsOfB).toEqual([{ id: RECORD_ID, note: seeded.note, amount_satang: seeded.amount }])
		expectSame(a, b)
	},
}
