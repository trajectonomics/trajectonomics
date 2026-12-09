import { expect } from "bun:test"
import type { CliSetup } from "../../src/cli"
import type { PhoneSetup } from "../../src/finish"
import type { World } from "../../src/world"
import { RECOVERY_KEY, type Seeded, seedBooks } from "./steps"

/** `sync join`'s result: what the first pull received and kept for review. */
export type JoinOutput = {
	readonly pulled: number
	readonly written: readonly { readonly type: string; readonly id: string }[]
	readonly review: readonly unknown[]
}

/** `sync status` when set up: the held and quarantined counts, the review, and the last comparison. */
export type SyncStatusOutput = {
	readonly setUp: boolean
	readonly held?: { readonly count: number }
	readonly quarantined?: { readonly count: number }
	readonly review?: readonly unknown[]
	readonly comparison?: { readonly agree: number; readonly disagree: readonly string[] } | null
}

/** A pull cycle's result (`sync pull`): the verdicts, what was written, and what was kept for review. */
export type CycleOutput = {
	readonly pulled: number
	readonly verdicts: { readonly applied: number; readonly held: number; readonly refused: number }
	readonly written: readonly { readonly type: string; readonly id: string }[]
	readonly review: readonly unknown[]
	readonly disagree?: readonly string[]
}

/** One account's amount in `balance`: a signed decimal string at THB's scale. */
export type BalanceRow = {
	readonly account: { readonly id: string; readonly name: string }
	readonly amount: string
}

/** `balance`'s result, with the Trial Balance when `--trial-balance` was given. */
export type BalanceOutput = {
	readonly rows: readonly BalanceRow[]
	readonly trialBalance?: {
		readonly rows: readonly {
			readonly account: { readonly id: string }
			readonly debit: string
			readonly credit: string
		}[]
		readonly totals:
			| readonly { readonly currency: string; readonly debit: string; readonly credit: string }[]
			| null
	}
}

/** One transaction in `tx list`, with its postings as signed decimal strings. */
export type TxListOutput = {
	readonly transactions: readonly {
		readonly id: string
		readonly memo: string | null
		readonly postings: readonly {
			readonly account: { readonly id: string }
			readonly amount: string
		}[]
	}[]
}

/**
 * A minor-unit amount as the CLI prints it at THB's scale: `1234567` → `"12345.67"`, `-` only when
 * negative, as `formatMinorUnits` does (`apps/cli/src/store/money.ts`).
 */
export function decimal(minor: number): string {
	const text = Math.abs(minor).toString().padStart(3, "0")
	const sign = minor < 0 ? "-" : ""
	return `${sign}${text.slice(0, -2)}.${text.slice(-2)}`
}

/** The decimal string of one account's balance row, failing when the account has no row. */
export function balanceOf(rows: readonly BalanceRow[], accountId: string): string {
	const row = rows.find((candidate) => candidate.account.id === accountId)
	if (row === undefined) throw new Error(`balance has no row for ${accountId}`)
	return row.amount
}

/**
 * Phone A seeds, turns Sync on and syncs, as in `twoPhones`; then CLI C inits an empty ledger and
 * joins with the password and token, pulling A's books in. Both must show a clean sync state.
 * `renameOtherIncome` (default true) renames A's default income category before it first syncs.
 */
export async function openjotAndCli(
	world: World,
	options: { readonly renameOtherIncome?: boolean } = {},
): Promise<{ readonly a: PhoneSetup; readonly c: CliSetup; readonly seeded: Seeded }> {
	const a = world.phone("a")
	const seeded = await seedBooks(a, world)
	if (options.renameOtherIncome ?? true) {
		// Works around #1558 (account names are unique across types in OpenRetire); remove when it is fixed.
		await a.phone.sql("UPDATE categories SET name_en = 'Other income' WHERE id = 'cat_other_in';")
	}
	const key = await a.phone.turnOn(a.relayUrl, world.token, world.password)
	expect(key).toMatch(RECOVERY_KEY)
	world.secret("recovery key", key)
	world.secret("recovery key without dashes", key.replaceAll("-", ""))
	world.secret("recovery key in lowercase", key.toLowerCase())
	expect((await a.phone.sync()).state).toBe("idle")
	const c = world.cli("c")
	await c.cli.json(["init"])
	const joined = await c.cli.json<JoinOutput>(["sync", "join", "--relay", c.relayUrl], {
		stdin: world.password,
		token: world.token,
	})
	expect(joined.pulled).toBeGreaterThan(0)
	expect(joined.review).toEqual([])
	const status = await c.cli.json<SyncStatusOutput>(["sync", "status"])
	expect(status.setUp).toBe(true)
	expect(status.held?.count).toBe(0)
	expect(status.quarantined?.count).toBe(0)
	expect(status.review).toEqual([])
	expect(status.comparison?.disagree ?? []).toEqual([])
	return { a, c, seeded }
}
