import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { type ImportResult, importResult } from "../lib/contract"
import { actualsSheet } from "../lib/view/check-in/actuals"
import { previewView } from "../lib/view/check-in/actuals-preview"
import { NO_ACTUALS_PROBLEMS } from "../lib/view/check-in/actuals-types"
import { CHART, sheetSnapshot } from "../lib/view/record-values/fixtures.test-support"
import { editSession } from "./edit.svelte.js"
import { actualsSession as session } from "./record-actuals.svelte.js"

const sheet = actualsSheet(sheetSnapshot(CHART))
if (sheet === null) throw new Error("no sheet")
const realFetch = globalThis.fetch
const imported: ImportResult = importResult.parse({
	dryRun: true,
	file: "-",
	rows: [
		{
			line: 2,
			status: "duplicate",
			externalRef: "dashboard:actuals:2026-10:gains",
			transaction: {
				id: null,
				date: "2026-10-31",
				memo: "Recorded in Check in",
				linkedTo: null,
				externalRef: "dashboard:actuals:2026-10:gains",
				version: 1,
				createdAt: "2026-10-31T00:00:00.000Z",
				updatedAt: "2026-10-31T00:00:00.000Z",
				postings: [
					{ ordinal: 0, accountId: "bank", amount: "120.00", currency: "THB", dimensions: null },
					{ ordinal: 1, accountId: "gains", amount: "-120.00", currency: "THB", dimensions: null },
				],
			},
		},
	],
	counts: { added: 0, duplicate: 1, rejected: 0 },
})

/** Answers every preview with the given body, as the loopback server would. */
function answer(body: unknown): void {
	globalThis.fetch = (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch
}

beforeEach(() => {
	editSession.token = "t"
	session.show()
	session.against = "bank"
	session.amounts = { gains: "120" }
})
afterEach(() => {
	globalThis.fetch = realFetch
	editSession.token = null
	editSession.clear()
	session.close()
	session.open = false
	session.against = ""
	session.amounts = {}
	session.problems = NO_ACTUALS_PROBLEMS
	session.previewed = null
	session.saved = null
})

describe("the month's preview", () => {
	test("disappears when a field is typed after it", async () => {
		answer({ ok: true, preview: true, imported })
		await session.check(sheet)
		expect(session.previewShown).toBe(true)
		session.amounts["gains"] = "200"
		expect(session.previewShown).toBe(false)
	})

	test("puts a refusal on the row the CLI named", async () => {
		answer({
			ok: false,
			error: {
				code: "external_ref_conflict",
				exitCode: 5,
				message: "The import was rejected and nothing was written.",
				details: {
					rows: [
						{
							line: 2,
							reason: { code: "external_ref_conflict", message: "This reference is taken" },
						},
					],
				},
			},
		})
		await session.check(sheet)
		expect(session.previewShown).toBe(false)
		expect(session.problems.rows["gains"]).toBe(
			"This month already has an entry for Gains. Change it with openretire tx amend.",
		)
	})

	test("shows a re-save as nothing new, in the preview's rows", async () => {
		answer({ ok: true, preview: true, imported })
		await session.check(sheet)
		if (session.previewed === null || !session.previewed.answer.ok) throw new Error("no preview")
		if (!("imported" in session.previewed.answer)) throw new Error("no import")
		const rows = previewView(session.previewed.answer.imported, sheet)
		expect(rows[0]?.status).toBe("Already recorded, nothing new")
		expect(rows[0]?.amount).toBe("120.00")
	})
})
