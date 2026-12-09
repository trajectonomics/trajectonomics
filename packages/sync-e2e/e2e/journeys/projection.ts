import { expect } from "bun:test"
import type { CliSetup } from "../../src/cli"
import type { PhoneSetup } from "../../src/finish"
import { rows } from "../../src/oracle-read"
import type { Leg, Projection, ProjectionEntry } from "./projection-pure"
import { minorUnits, sortLegs, spendingLegs } from "./projection-pure"
import type { TxListOutput } from "./steps-cli"

export type { Leg, Projection, ProjectionEntry } from "./projection-pure"
export { minorUnits, sortLegs, spendingLegs } from "./projection-pure"

/** The phone's projection of `ids`, read from its `records` and `record_legs`. Spending records only. */
export function phoneProjection(setup: PhoneSetup, ids: readonly string[]): Projection {
	const projection: Record<string, ProjectionEntry> = {}
	for (const id of ids) projection[id] = phoneEntry(setup, id)
	return projection
}

/**
 * One phone record as a projection entry, its legs built as the sync mapper builds them. It covers
 * spending records whose wallet is an account: a record with a pocket (`pocket_id`, which
 * `sync-mapper.md` puts before `account_id`) is not projected yet.
 */
function phoneEntry(setup: PhoneSetup, id: string): ProjectionEntry {
	const [row] = rows(
		setup.phone.dbPath,
		"SELECT kind, amount_satang, local_date, note, account_id, category_id FROM records WHERE id = ?",
		[id],
	)
	if (row === undefined) throw new Error(`phone ${setup.name} holds no record ${id}`)
	if (row["kind"] !== "spending")
		throw new Error(`phone ${setup.name} record ${id} is a ${String(row["kind"])}, not spending`)
	const parts = rows(
		setup.phone.dbPath,
		"SELECT kind, category_id, amount_satang FROM record_legs WHERE record_id = ? ORDER BY position",
		[id],
	).map((part) => partLeg(setup, id, part))
	const wallet = typeof row["account_id"] === "string" ? row["account_id"] : "openjot-no-wallet"
	const category =
		typeof row["category_id"] === "string" ? row["category_id"] : "openjot-no-spending-category"
	return {
		date: String(row["local_date"]),
		memo: row["note"] === null || row["note"] === undefined ? null : String(row["note"]),
		legs: spendingLegs(Number(row["amount_satang"]), wallet, category, parts),
	}
}

/** One `record_legs` part as a leg: a category part only, on its category, at its stored amount. */
function partLeg(setup: PhoneSetup, id: string, part: Record<string, unknown>): Leg {
	if (part["kind"] !== "category" || typeof part["category_id"] !== "string")
		throw new Error(`phone ${setup.name} record ${id} holds a part that is not a category part`)
	return { account: part["category_id"], amountMinor: Number(part["amount_satang"]) }
}

/** The CLI's projection of `ids`, read from `tx list`. */
export async function cliProjection(setup: CliSetup, ids: readonly string[]): Promise<Projection> {
	const listed = await setup.cli.json<TxListOutput>(["tx", "list"])
	const projection: Record<string, ProjectionEntry> = {}
	for (const id of ids) {
		const transaction = listed.transactions.find((candidate) => candidate.id === id)
		if (transaction === undefined)
			throw new Error(`cli ${setup.name} list holds no transaction ${id}`)
		projection[id] = {
			date: transaction.date,
			memo: transaction.memo ?? null,
			legs: sortLegs(
				transaction.postings.map((posting) => ({
					account: posting.account.id,
					amountMinor: minorUnits(posting.amount),
				})),
			),
		}
	}
	return projection
}

/** Fails unless the phone and the CLI project `ids` identically, printing both projections. */
export async function expectConverged(
	a: PhoneSetup,
	c: CliSetup,
	ids: readonly string[],
): Promise<void> {
	const phone = phoneProjection(a, ids)
	const cli = await cliProjection(c, ids)
	try {
		expect(cli).toEqual(phone)
	} catch (error) {
		throw new Error(
			`phone ${a.name} and cli ${c.name} do not converge:\nphone: ${JSON.stringify(phone)}\ncli: ${JSON.stringify(cli)}\n${error instanceof Error ? error.message : String(error)}`,
		)
	}
}
