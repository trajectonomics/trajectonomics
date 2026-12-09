import { expect } from "bun:test"
import type { Journey } from "./journey"
import { expectNoProblem, expectSame, RECORD_ID, seedBooks, syncBoth } from "./steps"
import { B_IDS, interruptedTurnOn, lostFirstPush, ownRecordsOf } from "./steps-join"
import { expectRecordIds, newRecordsSql } from "./steps-records"

/** The record A writes after the join, whose push the refusal interrupts. */
const A_LATER = "rec_a_later"

/**
 * Two phones that already hold records join one account. A's turn-on is interrupted and resumes; B's first push
 * is interrupted and resumes; then A's push is refused and resumes. Both phones converge on every record, once.
 */
export const existingDataJoinsAndResumes: Journey = {
	name: "existing-data-joins-and-resumes",
	async run(world) {
		const a = world.phone("a")
		await seedBooks(a, world)
		const key = await interruptedTurnOn(a, world)
		expectNoProblem(await a.phone.sync(), "A")
		const b = world.phone("b")
		await ownRecordsOf(b, world)
		await b.phone.addPhone(b.relayUrl, world.token, { password: world.password })
		await lostFirstPush(b)
		await syncBoth(a, b)
		expectSame(a, b)
		const joined = [RECORD_ID, ...B_IDS]
		expectRecordIds(a, joined)
		expectRecordIds(b, joined)
		await a.phone.sql(newRecordsSql(world, [A_LATER], "Later"))
		a.proxy.failNext({ method: "POST", path: /\/push$/, mode: "refuse" })
		const refused = await a.phone.sync()
		expect(refused.state).toBe("problem")
		expect(refused.problem).toBe("relay-unreachable")
		expect(a.proxy.records().some((e) => e.fault === "refuse" && /\/push$/.test(e.path))).toBe(true)
		expectNoProblem(await a.phone.sync(), "A")
		await syncBoth(a, b)
		expectSame(a, b)
		expectRecordIds(a, [...joined, A_LATER])
		expectRecordIds(b, [...joined, A_LATER])
		const c = world.phone("c")
		await c.phone.addPhone(c.relayUrl, world.token, { recoveryKey: key })
		await syncBoth(a, c)
		expectSame(a, c)
	},
}
