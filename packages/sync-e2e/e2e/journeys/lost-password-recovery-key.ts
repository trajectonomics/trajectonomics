import { expect } from "bun:test"
import { recordSql } from "./books"
import type { Journey } from "./journey"
import { expectNoProblem, expectSame, nineDigits, noteAndAmount, twoPhones } from "./steps"

/** The record C writes once it has opened Sync with the recovery key alone. */
const WRITTEN_ON_C = "rec_from_c"

/** A lost password: a new phone opens Sync with the recovery key alone, and what it writes reaches the first phone. */
export const lostPasswordRecoveryKey: Journey = {
	name: "lost-password-recovery-key",
	async run(world) {
		const { a, recoveryKey } = await twoPhones(world)
		const c = world.phone("c")
		await c.phone.addPhone(c.relayUrl, world.token, { recoveryKey })
		expectNoProblem(await c.phone.sync(), "C")
		expectSame(a, c)
		const note = world.memo("Written on C, which opened with the recovery key")
		const amount = world.amount(nineDigits())
		await c.phone.sql(recordSql(WRITTEN_ON_C, note, amount))
		expectNoProblem(await c.phone.sync(), "C")
		expectNoProblem(await a.phone.sync(), "A")
		expect(noteAndAmount(a, WRITTEN_ON_C)).toEqual({ note, amount })
		expectSame(a, c)
	},
}
