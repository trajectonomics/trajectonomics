import { expect } from "bun:test"
import type { Journey } from "./journey"
import { expectNoProblem, expectSame, noteAndAmount, RECORD_ID, syncBoth } from "./steps"
import { massDeleteHeldOnB } from "./steps-mass"
import { expectRecordIds } from "./steps-records"

/** B holds A's mass delete and then denies it: the held versions come back on both phones (root ADR 0002, decision 4). */
export const massDeleteHeldThenDenied: Journey = {
	name: "mass-delete-held-then-denied",
	async run(world) {
		const { a, b, deleted, seeded } = await massDeleteHeldOnB(world)
		const decided = await b.phone.decide(false)
		expectNoProblem(decided, "B")
		expect(decided.held).toEqual([])
		await syncBoth(a, b)
		expectRecordIds(a, deleted)
		expectRecordIds(b, deleted)
		expect(noteAndAmount(a, RECORD_ID)).toEqual({ note: seeded.note, amount: seeded.amount })
		expectSame(a, b)
	},
}
