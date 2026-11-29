import { describe, expect, test } from "bun:test"
import { editSchema } from "./edit"
import { actualsCsv, RECORD_ACTUALS_MAX_ENTRIES, recordActualsSchema } from "./record-actuals"

const BANK = "11111111-1111-4111-8111-111111111111"
const SALARY = "22222222-2222-4222-8222-222222222222"
const RENT = "33333333-3333-4333-8333-333333333333"

const edit = {
	kind: "record-actuals",
	against: BANK,
	date: "2026-10-31",
	entries: [
		{ account: SALARY, side: "income", amount: "1000.00" },
		{ account: RENT, side: "expense", amount: "250.50" },
	],
}

/** Whether the Edit list's schema refuses a body. */
function refused(body: unknown): void {
	expect(editSchema.safeParse(body).success).toBe(false)
}

describe("the record-actuals schema", () => {
	test("is part of the Edit list, and a preview is true or absent", () => {
		expect(editSchema.safeParse(edit).success).toBe(true)
		expect(editSchema.safeParse({ ...edit, preview: true }).success).toBe(true)
		refused({ ...edit, preview: false })
		refused({ ...edit, preview: "yes" })
	})

	test("refuses an id with a leading dash, a comma, a quote or a newline", () => {
		for (const id of [
			`-${SALARY}`,
			SALARY.replace("2222", "22,2"),
			SALARY.replace("2222", '22"2'),
			`${SALARY}\n`,
		]) {
			refused({ ...edit, entries: [{ account: id, side: "income", amount: "1" }] })
			refused({ ...edit, against: id })
		}
	})

	test("refuses 61 entries, an empty batch and a category named twice", () => {
		const row = { account: SALARY, side: "income", amount: "1" }
		refused({ ...edit, entries: [] })
		refused({ ...edit, entries: Array.from({ length: 61 }, () => row) })
		expect(
			editSchema.safeParse({
				...edit,
				entries: Array.from({ length: RECORD_ACTUALS_MAX_ENTRIES }, (_, at) => ({
					...row,
					account: `${String(at).padStart(8, "0")}-2222-4222-8222-222222222222`,
				})),
			}).success,
		).toBe(true)
		refused({ ...edit, entries: [row, { ...row }] })
	})

	test("refuses every amount that is not a plain positive decimal", () => {
		for (const amount of ["-1", "1.234", "1e5", " 1", "0", "0.00", "01", "", "1,000"]) {
			refused({ ...edit, entries: [{ account: SALARY, side: "income", amount }] })
		}
		expect(
			editSchema.safeParse({
				...edit,
				entries: [{ account: SALARY, side: "income", amount: "0.01" }],
			}).success,
		).toBe(true)
	})

	test("is strict: a memo, a note or any unknown key is refused", () => {
		refused({ ...edit, memo: "x" })
		refused({ ...edit, entries: [{ account: SALARY, side: "income", amount: "1", memo: "x" }] })
		refused({ ...edit, entries: [{ account: SALARY, side: "income" }] })
	})

	test("refuses a date that is not a calendar day", () => {
		for (const date of ["2026-02-30", "31/10/2026", "", "2026-10-31T00:00"])
			refused({ ...edit, date })
	})
})

describe("actualsCsv", () => {
	test("is the one import header and one row per entry, with the sides and keys the server builds", () => {
		const parsed = recordActualsSchema.parse(edit)
		expect(actualsCsv(parsed, "2026-10")).toBe(
			`${[
				"date,from,to,amount,memo,external_ref,project",
				`2026-10-31,${SALARY},${BANK},1000.00,Recorded in Check in,dashboard:actuals:2026-10:${SALARY},`,
				`2026-10-31,${BANK},${RENT},250.50,Recorded in Check in,dashboard:actuals:2026-10:${RENT},`,
			].join("\n")}\n`,
		)
	})

	test("60 entries still fit under the server's 1 MiB body cap", () => {
		const many = {
			...edit,
			entries: Array.from({ length: RECORD_ACTUALS_MAX_ENTRIES }, (_, at) => ({
				account: `${String(at).padStart(8, "0")}-2222-4222-8222-222222222222`,
				side: "income" as const,
				amount: "999999999999.99",
			})),
		}
		expect(RECORD_ACTUALS_MAX_ENTRIES).toBe(60)
		const body = JSON.stringify({ ...many, preview: true })
		expect(editSchema.safeParse(JSON.parse(body)).success).toBe(true)
		expect(new TextEncoder().encode(body).length).toBeLessThan(1024 * 1024)
		// The CSV's idempotency keys are built here, not sent by the page.
		const csv = actualsCsv(recordActualsSchema.parse(many), "2026-10")
		expect(csv.split("\n").length).toBe(RECORD_ACTUALS_MAX_ENTRIES + 2)
	})
})
