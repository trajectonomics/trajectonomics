import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { editSession } from "../../client/edit.svelte.js"
import { actualsSession as session } from "../../client/record-actuals.svelte.js"
import { importResult } from "../../lib/contract"
import { actualsSheet } from "../../lib/view/check-in/actuals"
import { CHART, sheetSnapshot } from "../../lib/view/record-values/fixtures.test-support"
import ActualsStep from "./ActualsStep.svelte"

const snapshot = sheetSnapshot(CHART)
const sheet = actualsSheet(snapshot)
if (sheet === null) throw new Error("no sheet")
const realFetch = globalThis.fetch
const page = (canRecord = true) => render(ActualsStep, { props: { snapshot, canRecord } }).body

beforeEach(() => {
	editSession.token = "t"
	session.show()
	session.against = "bank"
	session.amounts = { gains: "120" }
	setTestUrl("http://127.0.0.1/check-in/")
})
afterEach(() => {
	globalThis.fetch = realFetch
	editSession.token = null
	editSession.clear()
	session.close()
	session.open = false
	session.against = ""
	session.amounts = {}
	session.problems = { rows: {} }
	session.previewed = null
	session.saved = null
})

describe("the Check in actuals step", () => {
	test("shows the section and the form where Edits run", () => {
		const body = page()
		expect(body).toContain('aria-labelledby="check-in-actuals"')
		expect(body).toContain("What happened this month")
		expect(body).toContain(">Record what happened</button>")
		expect(body).toContain(
			"Enter what came in and what went out in Oct 2026. Leave a row blank to skip it.",
		)
		expect(body).toMatch(/<input id="actual-gains"/)
		expect(body).toMatch(/<input id="actual-rent"/)
		expect(body).toContain(">Check before saving</button>")
	})

	test("shows only the line where Edits are hidden", () => {
		const body = page(false)
		expect(body).toContain(
			"Open your plan in OpenRetire on your own computer to record this month.",
		)
		expect(body).not.toContain("Record what happened")
		expect(body).not.toMatch(/<input id="actual-/)
	})

	test("asks for an asset account when none can be posted against", () => {
		const body = render(ActualsStep, {
			props: {
				snapshot: sheetSnapshot(CHART.filter((account) => account.type !== "asset")),
				canRecord: true,
			},
		}).body
		expect(body).toContain("Add an account to post against first.")
		expect(body).not.toContain("Record what happened")
	})

	test("asks for categories when the ledger has none", () => {
		const body = render(ActualsStep, {
			props: {
				snapshot: sheetSnapshot(CHART.filter((account) => account.type === "asset")),
				canRecord: true,
			},
		}).body
		expect(body).toContain(
			"No income or spending categories yet. Add one with openretire account add.",
		)
	})

	test("puts a refusal beside its category and says nothing was saved otherwise", () => {
		session.problems = {
			rows: {
				gains: "This month already has an entry for Gains. Change it with openretire tx amend.",
			},
		}
		expect(page()).toContain('id="actual-gains-problem"')
		session.problems = { rows: {}, general: "Nothing was saved." }
		expect(page()).toContain("Nothing was saved.")
	})
})

describe("the preview and the saved month", () => {
	test("shows the dry run's rows before anything is written", async () => {
		globalThis.fetch = (async () =>
			new Response(
				JSON.stringify({
					ok: true,
					preview: true,
					imported: importResult.parse({
						dryRun: true,
						file: "-",
						rows: [
							{
								line: 2,
								status: "added",
								externalRef: "dashboard:actuals:2026-10:gains",
								transaction: {
									id: null,
									date: "2026-10-31",
									memo: null,
									linkedTo: null,
									externalRef: "dashboard:actuals:2026-10:gains",
									version: 1,
									createdAt: "2026-10-31T00:00:00.000Z",
									updatedAt: "2026-10-31T00:00:00.000Z",
									postings: [
										{
											ordinal: 0,
											accountId: "bank",
											amount: "120.00",
											currency: "THB",
											dimensions: null,
										},
										{
											ordinal: 1,
											accountId: "gains",
											amount: "-120.00",
											currency: "THB",
											dimensions: null,
										},
									],
								},
							},
						],
						counts: { added: 1, duplicate: 0, rejected: 0 },
					}),
				}),
			)) as unknown as typeof fetch
		await session.check(sheet)
		const body = page()
		expect(body).toContain("Here is what openretire would write. Nothing is saved yet.")
		expect(body).toContain("from Gains to Bank")
		expect(body).toContain(">Save to ledger</button>")
		expect(body).toContain(">Back</button>")
		expect(body).not.toMatch(/<input id="actual-gains"/)
	})

	test("shows the CLI's count after a save and Done", () => {
		session.saved = importResult.parse({
			dryRun: false,
			file: "-",
			rows: [],
			counts: { added: 2, duplicate: 0, rejected: 0 },
		})
		const body = page()
		expect(body).toContain("Saved 2 entries to Oct 2026.")
		expect(body).toContain(">Done</button>")
	})
})
