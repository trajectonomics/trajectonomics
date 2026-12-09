import { expect } from "bun:test"
import { rows } from "../../src/oracle-read"
import { sqlText } from "./books"
import type { Journey } from "./journey"
import { expectSame, syncBoth, twoPhones } from "./steps"
import { postingsOf } from "./steps-records"

const RULE = "rule_rent"

/** A fixed past day: the rule is due on it, and its posting is dated it. */
const DUE = "2026-03-10"

/**
 * Rent due on two phones that are both offline is posted once, not twice: the posting's id is the rule and the
 * due day, so the two postings are the same record (issues #583 and #1507, `phone_tests.rs`).
 */
export const recurringRentPostedOnce: Journey = {
	name: "recurring-rent-posted-once",
	async run(world) {
		const { a, b } = await twoPhones(world)
		await a.phone.sql(rentRuleSql(world.memo("Rent for the flat, a monthly rule")))
		await syncBoth(a, b)
		expect(
			rows(b.phone.dbPath, "SELECT id FROM recurring_rules WHERE id = ?", [RULE]),
		).toHaveLength(1)
		a.proxy.setOffline(true)
		b.proxy.setOffline(true)
		expect(await a.phone.postRecurring(DUE)).toBe(1)
		expect(await b.phone.postRecurring(DUE)).toBe(1)
		a.proxy.setOffline(false)
		b.proxy.setOffline(false)
		await syncBoth(a, b)
		expectSame(a, b)
		expect(postingsOf(a, RULE, DUE)).toHaveLength(1)
		expect(postingsOf(b, RULE, DUE)).toHaveLength(1)
	},
}

/** A monthly rent rule, written as `phone_tests.rs` writes it, on the seed's account. Its note is a registered memo. */
function rentRuleSql(note: string): string {
	return [
		"INSERT INTO recurring_rules (id, kind, amount_satang, account_id, payee_raw, note, tag_ids,",
		"    frequency, next_run_date, active, counts_as_income)",
		`  VALUES ('${RULE}', 'spending', 500000, 'bank_test', 'Landlord', ${sqlText(note)}, '[]',`,
		`    'monthly', '${DUE}', 1, 1);`,
	].join("\n")
}
