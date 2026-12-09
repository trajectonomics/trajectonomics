import { expect } from "bun:test"
import type { Journey } from "./journey"
import { expectNoProblem, expectSame, syncBoth } from "./steps"
import { massDeleteHeldOnB } from "./steps-mass"
import { expectRecordIds } from "./steps-records"

/** B holds A's mass delete and then approves it: the deletes stand, and every record is gone on both phones. */
export const massDeleteHeldThenApproved: Journey = {
	name: "mass-delete-held-then-approved",
	async run(world) {
		const { a, b } = await massDeleteHeldOnB(world)
		const decided = await b.phone.decide(true)
		expectNoProblem(decided, "B")
		expect(decided.held).toEqual([])
		await syncBoth(a, b)
		expectRecordIds(a, [])
		expectRecordIds(b, [])
		expectSame(a, b)
	},
}
