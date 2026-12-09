import { expect } from "bun:test"
import { randomInt } from "../../src/random"
import type { Journey } from "./journey"
import { expectNoProblem } from "./steps"
import {
	type BalanceOutput,
	type CycleOutput,
	decimal,
	openjotAndCli,
	type TxListOutput,
} from "./steps-cli"

const PART_CATEGORY_SQL = [
	"INSERT INTO categories (id, name_en, name_th, kind, icon, color, is_system, sort_order, archived)",
	"  VALUES ('cat_part', 'Test part', 'หมวดทดสอบ', 'spending', 'x', '#333333', 0, 4, 0);",
].join("\n")

/** A split spending record as the phone upserts it: one part on its own category, the rest on the main one. */
function splitRecord(total: number, part: number, note: string): Record<string, unknown> {
	return {
		kind: "spending",
		amountSatang: total,
		localDate: "2026-03-04",
		localTime: "09:15",
		accountId: "bank_test",
		categoryId: "cat_test",
		payeeRaw: "Cafe",
		note,
		tagIds: [],
		legs: [{ kind: "category", categoryId: "cat_part", label: null, amountSatang: part }],
	}
}

/** A decimal string at THB's scale back to minor units, exactly. */
function minorOf(text: string): number {
	const negative = text.startsWith("-")
	const [whole = "0", cents = "00"] = (negative ? text.slice(1) : text).split(".")
	const value = Number(whole) * 100 + Number(cents)
	return negative ? -value : value
}

/**
 * A split OpenJot spend balances in the CLI: C pulls it whole (wallet −total, main category the
 * remainder, part category its amount), and its trial balance balances, stating the seed's spend
 * beside the split's legs.
 */
export const openjotSplitBalancesInTrialBalance: Journey = {
	name: "openjot-split-balances-in-trial-balance",
	async run(world) {
		const { a, c, seeded } = await openjotAndCli(world)
		await a.phone.sql(PART_CATEGORY_SQL)
		const part = world.amount(randomInt(100_000_000, 500_000_000))
		const total = world.amount(randomInt(600_000_000, 1_000_000_000))
		const rest = world.amount(total - part)
		const id = await a.phone.upsertRecord(splitRecord(total, part, world.memo("Split in OpenJot")))
		expectNoProblem(await a.phone.sync(), "A")
		const pulled = await c.cli.json<CycleOutput>(["sync", "pull"])
		expect(pulled.verdicts.refused).toBe(0)
		expect(pulled.review).toEqual([])
		const listed = await c.cli.json<TxListOutput>(["tx", "list"])
		const transaction = listed.transactions.find((candidate) => candidate.id === id)
		const byAccount = new Map(
			(transaction?.postings ?? []).map((posting) => [posting.account.id, posting.amount]),
		)
		expect([...byAccount.keys()].sort()).toEqual(["bank_test", "cat_part", "cat_test"])
		expect(byAccount.get("bank_test")).toBe(decimal(-total))
		expect(byAccount.get("cat_test")).toBe(decimal(rest))
		expect(byAccount.get("cat_part")).toBe(decimal(part))
		const sum = [...byAccount.values()].reduce((acc, text) => acc + minorOf(text), 0)
		expect(sum).toBe(0)
		const balance = await c.cli.json<BalanceOutput>([
			"balance",
			"--as-of",
			"2026-12-31",
			"--trial-balance",
		])
		const trial = balance.trialBalance?.rows ?? []
		const rowOf = (accountId: string) => trial.find((row) => row.account.id === accountId)
		expect(rowOf("bank_test")?.credit).toBe(decimal(seeded.amount + total))
		expect(rowOf("cat_test")?.debit).toBe(decimal(seeded.amount + rest))
		expect(rowOf("cat_part")?.debit).toBe(decimal(part))
		const totals = balance.trialBalance?.totals ?? []
		expect(totals).toHaveLength(1)
		expect(totals[0]?.debit).toBe(totals[0]?.credit)
	},
}
