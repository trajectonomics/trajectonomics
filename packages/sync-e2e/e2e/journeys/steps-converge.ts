import { expect } from "bun:test"
import type { CliSetup } from "../../src/cli"
import type { PhoneSetup } from "../../src/finish"
import type { World } from "../../src/world"
import { recordSql } from "./books"
import { expectNoProblem, nineDigits } from "./steps"
import { type CycleOutput, openjotAndCli, type TxListOutput } from "./steps-cli"

/** The record both apps edit offline, and the amount and note it starts from on both. */
export type ConvergeStart = {
	readonly a: PhoneSetup
	readonly c: CliSetup
	readonly id: string
	readonly amount: number
}

/**
 * One phone record both apps hold before either goes offline: the phone inserts `rec_conv` on the
 * seed's bank and category, syncs, and the CLI pulls it, so `tx list` holds it on both sides.
 */
export async function convergeStart(world: World): Promise<ConvergeStart> {
	const { a, c } = await openjotAndCli(world)
	const id = "rec_conv"
	const amount = world.amount(nineDigits())
	await a.phone.sql(recordSql(id, world.memo("Converge start"), amount))
	expectNoProblem(await a.phone.sync(), "A")
	const pulled = await c.cli.json<CycleOutput>(["sync", "pull"])
	expect(pulled.verdicts.refused).toBe(0)
	expect(pulled.review).toEqual([])
	const listed = await c.cli.json<TxListOutput>(["tx", "list"])
	expect(listed.transactions.some((transaction) => transaction.id === id)).toBe(true)
	return { a, c, id, amount }
}

/**
 * The CLI changes only a transaction's memo. There is no memo-only command, so this amends with
 * the transaction's current date and unchanged postings (`tx amend <id> --postings -`,
 * `apps/cli/src/commands/tx/amend.ts`), which in a synced ledger rewrites the same id in place.
 */
export async function cliSetMemo(c: CliSetup, id: string, memo: string): Promise<void> {
	const listed = await c.cli.json<TxListOutput>(["tx", "list"])
	const transaction = listed.transactions.find((candidate) => candidate.id === id)
	if (transaction === undefined) throw new Error(`cli ${c.name} list holds no transaction ${id}`)
	const document = {
		date: transaction.date,
		memo,
		postings: transaction.postings.map((posting) => ({
			account: posting.account.id,
			amount: posting.amount,
			currency: posting.currency,
		})),
	}
	await c.cli.json(["tx", "amend", id, "--postings", "-"], { stdin: JSON.stringify(document) })
}

/** Fails unless the CLI still lists `ledger.transaction` `id` as unpushed (`sync status`, read with no relay). */
export async function expectCliUnpushed(c: CliSetup, id: string): Promise<void> {
	const status = await c.cli.json<{
		readonly setUp: boolean
		readonly unpushed?: {
			readonly count: number
			readonly records: readonly { readonly type: string; readonly id: string }[]
		}
	}>(["sync", "status"])
	expect(status.setUp).toBe(true)
	expect(
		(status.unpushed?.records ?? []).some(
			(record) => record.type === "ledger.transaction" && record.id === id,
		),
	).toBe(true)
}
