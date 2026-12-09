import { expect } from "bun:test"
import type { Journey } from "./journey"
import { expectNoProblem, later, nineDigits, RECORD_ID, setAmount, setNote } from "./steps"
import {
	type BalanceOutput,
	balanceOf,
	type CycleOutput,
	decimal,
	openjotAndCli,
	type TxListOutput,
} from "./steps-cli"

/**
 * An OpenJot edit reaches the CLI: after C joins and pulls, its balance states the seed's spend; A
 * changes the record's amount and note and syncs; C pulls with no token (the stored one must serve),
 * and its balance and transaction memo state the edit.
 */
export const openjotEditShowsInOpenretireBalance: Journey = {
	name: "openjot-edit-shows-in-openretire-balance",
	async run(world) {
		const { a, c, seeded } = await openjotAndCli(world)
		const before = await c.cli.json<BalanceOutput>(["balance", "--as-of", "2026-12-31"])
		expect(balanceOf(before.rows, "bank_test")).toBe(decimal(-seeded.amount))
		expect(balanceOf(before.rows, "cat_test")).toBe(decimal(seeded.amount))
		let edited = nineDigits()
		while (edited === seeded.amount) edited = nineDigits()
		world.amount(edited)
		const note = world.memo("Edited in OpenJot")
		await later()
		await setAmount(a, RECORD_ID, edited)
		await setNote(a, RECORD_ID, note)
		expectNoProblem(await a.phone.sync(), "A")
		const pulled = await c.cli.json<CycleOutput>(["sync", "pull"])
		expect(pulled.verdicts.refused).toBe(0)
		expect(pulled.review).toEqual([])
		expect(pulled.written.some((record) => record.id === RECORD_ID)).toBe(true)
		const after = await c.cli.json<BalanceOutput>(["balance", "--as-of", "2026-12-31"])
		expect(balanceOf(after.rows, "bank_test")).toBe(decimal(-edited))
		expect(balanceOf(after.rows, "cat_test")).toBe(decimal(edited))
		const listed = await c.cli.json<TxListOutput>(["tx", "list"])
		const transaction = listed.transactions.find((candidate) => candidate.id === RECORD_ID)
		expect(transaction?.memo).toBe(note)
	},
}
