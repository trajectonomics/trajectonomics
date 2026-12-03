// The record-actuals Edit against the real traj, over the fictional ledger: a preview writes nothing, a
// write posts the batch through `tx import -`, and a re-save is reported as a duplicate (web ADR 0041).
import { afterAll, afterEach, describe, expect, test } from "bun:test"
import type { Snapshot } from "../src/lib/contract"
import type { RecordActualsEdit } from "../src/lib/edit/record-actuals"
import { recordActualsSchema } from "../src/lib/edit/record-actuals"
import {
	BINARY,
	disposeEditor,
	ledgerHome,
	postEdit,
	SLOW_MS,
	setupEditor,
} from "./edit-fixture.test-support"
import { settle } from "./editor-running.test-support"
import { recordActuals } from "./serve-record-actuals"

const GHOST = "99999999-9999-4999-8999-999999999999"
const DATE = "2026-10-31"

/** The served Snapshot's reads, after the last Edit. */
async function held(): Promise<Snapshot> {
	const editor = await setupEditor()
	const snapshot = JSON.parse(editor.body ?? "null") as Snapshot | null
	if (snapshot === null) throw new Error("the editor has no Snapshot")
	return snapshot
}

/** The chart of accounts the held Snapshot read, or the reason it could not read it. */
async function accounts() {
	const read = (await held()).reads.accounts
	if (!read.ok) throw new Error(read.error.message)
	return read.data.accounts
}

/** An account's id by its name, from the held Snapshot's chart of accounts. */
async function idOf(name: string): Promise<string> {
	const found = (await accounts()).find((account) => account.name === name)
	if (found === undefined) throw new Error(`no account ${name}`)
	return found.id
}

/** A two-row Edit: salary in, rent out, counted against Bank. */
async function body(): Promise<string> {
	return JSON.stringify({
		kind: "record-actuals",
		against: await idOf("Bank"),
		date: DATE,
		entries: [
			{ account: await idOf("Salary"), side: "income", amount: "1234.56" },
			{ account: await idOf("Rent"), side: "expense", amount: "234.56" },
		],
	})
}

/** Calls the server's own run with a chosen held Snapshot; openretire never starts in these cases. */
async function call(edit: RecordActualsEdit, snapshot?: Snapshot | null) {
	return recordActuals(
		{
			traj: { binary: "/nonexistent/traj" },
			held: snapshot === undefined ? await held() : snapshot,
			refresh: () => Promise.reject(new Error("openretire ran")),
		},
		edit,
	)
}

/** The transactions openretire itself states, with their external refs. */
function transactions(): { id: string; externalRef: string | null }[] {
	const run = Bun.spawnSync([BINARY, "tx", "list", "--json"], {
		env: { ...process.env, TRAJ_HOME: ledgerHome(), DO_NOT_TRACK: "1" },
	})
	return (
		JSON.parse(run.stdout.toString()) as {
			transactions: { id: string; externalRef: string | null }[]
		}
	).transactions
}

afterEach(settle, SLOW_MS)
afterAll(disposeEditor)

/** Every test here may build the fictional ledger once, so it gets the long timeout the others use. */
const slowTest = (name: string, fn: () => Promise<void>) => test(name, fn, SLOW_MS)

describe("the refusals before openretire runs", () => {
	slowTest("no_accounts when the Snapshot holds no chart of accounts", async () => {
		const edit = recordActualsSchema.parse(await JSON.parse(await body()))
		const response = await call(edit, null)
		expect(response.status).toBe(400)
		expect(((await response.json()) as { error: { code: string } }).error.code).toBe("no_accounts")
	})

	slowTest("unknown_account for an id the Snapshot does not hold", async () => {
		const edit = recordActualsSchema.parse({
			kind: "record-actuals",
			against: await idOf("Bank"),
			date: DATE,
			entries: [{ account: GHOST, side: "income", amount: "1.00" }],
		})
		const response = await call(edit)
		expect(response.status).toBe(400)
		expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
			"unknown_account",
		)
	})

	slowTest("bad_against when Count against is not an open leaf asset", async () => {
		const parsed = JSON.parse(await body()) as RecordActualsEdit
		const response = await call({ ...parsed, against: await idOf("Fund Return") })
		expect(response.status).toBe(400)
		expect(((await response.json()) as { error: { code: string } }).error.code).toBe("bad_against")
	})

	slowTest("wrong_side when an entry's side differs from its account's type", async () => {
		const parsed = JSON.parse(await body()) as RecordActualsEdit
		const response = await call({
			...parsed,
			entries: [{ account: await idOf("Salary"), side: "expense", amount: "1.00" }],
		})
		expect(response.status).toBe(400)
		expect(((await response.json()) as { error: { code: string } }).error.code).toBe("wrong_side")
	})

	slowTest("currency_mismatch when an entry's currency differs from Count against's", async () => {
		const parsed = JSON.parse(await body()) as RecordActualsEdit
		const changed = structuredClone(await held())
		const read = changed.reads.accounts
		if (!read.ok) throw new Error(read.error.message)
		const salary = read.data.accounts.find((account) => account.name === "Salary")
		if (salary === undefined) throw new Error("no Salary account")
		salary.currency = "USD"
		const response = await call(parsed, changed)
		expect(response.status).toBe(400)
		expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
			"currency_mismatch",
		)
	})

	slowTest("bad_date outside the As-of month, after the As-of or not a real day", async () => {
		const parsed = JSON.parse(await body()) as RecordActualsEdit
		for (const date of ["2026-11-30", "2026-09-30", "2026-10-32"]) {
			const response = await call({ ...parsed, date })
			expect(response.status).toBe(400)
			expect(((await response.json()) as { error: { code: string } }).error.code).toBe("bad_date")
		}
	})
})

describe("the record-actuals Edit against real traj", () => {
	test(
		"a preview writes nothing; the write posts both rows; a replay is duplicate, a changed amount a conflict",
		async () => {
			const before = transactions().length
			const preview = JSON.stringify({ ...(JSON.parse(await body()) as object), preview: true })
			const dryAnswer = (await postEdit(preview)).answer
			if (!dryAnswer.ok) throw new Error(dryAnswer.error.message)
			const previewed = (dryAnswer as unknown as { imported: { rows: { status: string }[] } })
				.imported
			expect(previewed.rows.map((row) => row.status)).toEqual(["added", "added"])
			expect(transactions()).toHaveLength(before)

			const written = (await postEdit(await body())).answer
			if (!written.ok) throw new Error(written.error.message)
			const imported = (
				written as unknown as {
					imported: { rows: { externalRef: string }[]; counts: { added: number } }
				}
			).imported
			expect(imported.counts.added).toBe(2)
			expect(transactions()).toHaveLength(before + 2)
			const refs = transactions().map((row) => row.externalRef)
			for (const row of imported.rows) expect(refs).toContain(row.externalRef)

			const again = (await postEdit(await body())).answer
			if (!again.ok) throw new Error(again.error.message)
			const replayed = (
				again as unknown as {
					imported: { rows: { status: string }[]; counts: { duplicate: number } }
				}
			).imported
			expect(replayed.rows.map((row) => row.status)).toEqual(["duplicate", "duplicate"])
			expect(replayed.counts.duplicate).toBe(2)
			expect(transactions()).toHaveLength(before + 2)

			// A changed amount for a month already recorded is the CLI's conflict, answered as data: the whole
			// batch is refused and nothing more is written.
			const parsed = JSON.parse(await body()) as RecordActualsEdit
			const changed = {
				...parsed,
				entries: parsed.entries.map((entry, index) =>
					index === 0 ? { ...entry, amount: "999.99" } : entry,
				),
			}
			const conflict = (await postEdit(JSON.stringify(changed))).answer
			expect(conflict.ok).toBe(false)
			if (!conflict.ok) expect(conflict.error.code).toBe("external_ref_conflict")
			expect(transactions()).toHaveLength(before + 2)
		},
		SLOW_MS,
	)
})
