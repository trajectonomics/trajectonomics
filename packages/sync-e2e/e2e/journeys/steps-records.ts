import { expect } from "bun:test"
import type { PhoneSetup } from "../../src/finish"
import { rows } from "../../src/oracle-read"
import type { World } from "../../src/world"
import { type Books, recordSql, SEED_BOOKS } from "./books"
import { nineDigits } from "./steps"

/** The ids of the records a phone holds, in id order. */
export function recordIdsOf(setup: PhoneSetup): string[] {
	return rows(setup.phone.dbPath, "SELECT id FROM records ORDER BY id").map((row) =>
		String(row["id"]),
	)
}

/** Fails unless the phone holds exactly these records: a missing one, an extra one or a duplicate fails. */
export function expectRecordIds(setup: PhoneSetup, ids: readonly string[]): void {
	expect(recordIdsOf(setup)).toEqual([...ids].sort())
}

/** SQL that adds one record per id, each with a memo and a nine-digit amount that the search registers. */
export function newRecordsSql(
	world: World,
	ids: readonly string[],
	label: string,
	on: Books = SEED_BOOKS,
): string {
	return ids
		.map((id) => recordSql(id, world.memo(`${label} ${id}`), world.amount(nineDigits()), on))
		.join("\n")
}

/** The records a recurring rule posted on a day: a posting is a record with the rule's id and that local date. */
export function postingsOf(setup: PhoneSetup, rule: string, due: string): string[] {
	const found = rows(
		setup.phone.dbPath,
		"SELECT id FROM records WHERE recurring_rule_id = ? AND local_date = ? ORDER BY id",
		[rule, due],
	)
	return found.map((row) => String(row["id"]))
}

/** The account a phone's Sync belongs to: the author of every change the phone makes, in its `sync_engine` row. */
export function accountIdOf(setup: PhoneSetup): string {
	const [row] = rows(setup.phone.dbPath, "SELECT account_id FROM sync_engine WHERE id = 1")
	const account = row?.["account_id"]
	if (typeof account !== "string") throw new Error(`${setup.name} holds no account id`)
	return account
}
