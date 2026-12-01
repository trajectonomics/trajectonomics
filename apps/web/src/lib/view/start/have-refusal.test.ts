import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { ACCOUNT } from "../../edit/setup-fixtures.test-support"
import type { HaveAnswers, HaveRow } from "./have"
import { addedRowOf, haveAddRefusal, haveProblemOf, refusalAboveOf } from "./have-refusal"

const ROWS: readonly HaveRow[] = [
	{ key: "have-1", tile: "bank", name: "Bangkok Bank", value: "120000", owner: "partner" },
	{ key: "have-2", tile: "loan", name: "Car loan", value: "300000", owner: "shared" },
]

/** Two assets with no value, so the document prepends no Opening balances row. */
const EMPTY: readonly HaveRow[] = [
	{ key: "have-1", tile: "bank", name: "Fresh", value: "", owner: "me" },
	{ key: "have-2", tile: "cash", name: "Elsewhere", value: "", owner: "me" },
]

const ANSWERS: HaveAnswers = {
	listed: [{ id: ACCOUNT, name: "Savings", side: "have", amount: "5000.00", owner: "me" }],
	rows: ROWS,
}

/** The CLI's refusal of one add, at the path it names. */
function failure(path: string, code = "account_name_taken") {
	return { code, exitCode: 2, message: "That name is taken.", path }
}

describe("the add-accounts refusal", () => {
	test("names the row past the Opening balances row the document prepends", () => {
		expect(addedRowOf("document.accounts.1.name", ROWS)?.key).toBe("have-1")
		expect(addedRowOf("document.accounts.2.value", ROWS)?.key).toBe("have-2")
		expect(addedRowOf("document.accounts.0.name", ROWS)).toBeNull()
		expect(addedRowOf("document.accounts.9.name", ROWS)).toBeNull()
		expect(addedRowOf(undefined, ROWS)).toBeNull()
	})

	test("without a stated value, no Opening balances row shifts the paths", () => {
		expect(addedRowOf("document.accounts.1.name", EMPTY)?.key).toBe("have-2")
		expect(addedRowOf("document.accounts.0.name", EMPTY)?.key).toBe("have-1")
		expect(addedRowOf("document.accounts.2.name", EMPTY)).toBeNull()
	})

	test("keeps the CLI's words and marks the row and field it names", () => {
		const refusal = haveAddRefusal(failure("document.accounts.2.value"), null, ROWS)
		expect(refusal).toMatchObject({ row: "have-2", field: "value", message: "That name is taken." })
	})

	test("marks no row for the page's busy sentence", () => {
		const busy = { code: "database_busy", exitCode: 2, message: "Busy." }
		expect(haveAddRefusal(busy, null, ROWS).row).toBeNull()
	})
})

describe("where a refusal shows", () => {
	test("stays on a drawn row, and sits above Next for any other", () => {
		const onRow = { row: "have-2", message: "No.", hint: null, fromCli: true }
		const elsewhere = { row: "a-card", message: "No.", hint: null, fromCli: true }
		expect(refusalAboveOf(onRow, ANSWERS)).toBeNull()
		expect(refusalAboveOf(elsewhere, ANSWERS)).toBe(elsewhere)
		expect(refusalAboveOf({ ...onRow, row: null }, ANSWERS)).not.toBeNull()
		expect(refusalAboveOf(null, ANSWERS)).toBeNull()
	})

	test("reads a locally checked Account owner's row by its ledger id", () => {
		const body = coupleBody({ accountOwners: [{ account: ACCOUNT, person: "shared" }] })
		const error = {
			issues: [{ path: ["accountOwners", 0, "person"], message: "shared needs a partner" }],
		}
		expect(haveProblemOf(error, body)).toEqual({
			row: ACCOUNT,
			field: null,
			message: "shared needs a partner",
			hint: null,
			fromCli: false,
		})
	})
})
