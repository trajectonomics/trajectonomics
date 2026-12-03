import { describe, expect, test } from "bun:test"
import { type ImportResult, importResult } from "../../contract"
import { CHART, sheetSnapshot } from "../record-values/fixtures.test-support"
import { actualsSheet } from "./actuals"
import { previewView } from "./actuals-preview"
import { actualsRefusal } from "./actuals-refusal"

const sheet = () => {
	const built = actualsSheet(sheetSnapshot(CHART))
	if (built === null) throw new Error("no sheet")
	return built
}

function result(status: "added" | "duplicate", accountId: string): ImportResult {
	return importResult.parse({
		dryRun: true,
		file: "-",
		rows: [
			{
				line: 2,
				status,
				externalRef: `dashboard:actuals:2026-10:${accountId}`,
				transaction: {
					id: null,
					date: "2026-10-31",
					memo: "Recorded in Check in",
					linkedTo: null,
					externalRef: `dashboard:actuals:2026-10:${accountId}`,
					version: 1,
					createdAt: "2026-10-31T00:00:00.000Z",
					updatedAt: "2026-10-31T00:00:00.000Z",
					postings: [
						{ ordinal: 0, accountId: "bank", amount: "120.00", currency: "THB", dimensions: null },
						{ ordinal: 1, accountId, amount: "-120.00", currency: "THB", dimensions: null },
					],
				},
			},
		],
		counts: {
			added: status === "added" ? 1 : 0,
			duplicate: status === "duplicate" ? 1 : 0,
			rejected: 0,
		},
	})
}

describe("the rows a preview shows", () => {
	test("read the names and amounts from the CLI's own postings", () => {
		const rows = previewView(result("added", "gains"), sheet())
		expect(rows).toEqual([
			{
				key: "dashboard:actuals:2026-10:gains",
				name: "Gains",
				amount: "120.00",
				from: "Gains",
				to: "Bank",
				status: "",
			},
		])
	})

	test("say a re-save wrote nothing", () => {
		expect(previewView(result("duplicate", "rent"), sheet())[0]?.status).toBe(
			"Already recorded, nothing new",
		)
	})
})

describe("a refusal", () => {
	const sent = [{ id: "gains", name: "Gains", side: "income" as const }]

	test("puts a repeated reference on its row, naming what to change", () => {
		const error = {
			code: "external_ref_conflict",
			exitCode: 5,
			message: "The import was rejected and nothing was written.",
			details: {
				rows: [
					{
						line: 2,
						reason: {
							code: "external_ref_conflict",
							message: "A different entry uses this reference",
						},
					},
				],
			},
		}
		expect(actualsRefusal(error, sent)).toEqual({
			rows: {
				gains: "This month already has an entry for Gains. Change it with openretire tx amend.",
			},
		})
	})

	test("puts another row's reason on that row", () => {
		const error = {
			code: "account_archived",
			exitCode: 3,
			message: "The import was rejected and nothing was written.",
			details: {
				rows: [{ line: 2, reason: { code: "account_archived", message: "Gains is closed" } }],
			},
		}
		expect(actualsRefusal(error, sent)).toEqual({ rows: { gains: "Gains is closed" } })
	})

	test("maps a server code to plain words for the whole month", () => {
		for (const [code, words] of [
			["bad_against", "Choose a current asset account to post against."],
			["bad_date", "Choose a day in the month shown."],
			[
				"currency_mismatch",
				"An entry uses a different currency from the account you post against.",
			],
		] as const) {
			expect(actualsRefusal({ code, exitCode: 2, message: code }, sent).general).toBe(words)
		}
	})

	test("says nothing was saved when there is no error to place", () => {
		expect(actualsRefusal(null, sent)).toEqual({ rows: {} })
	})
})
