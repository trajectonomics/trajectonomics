import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { snapshotLoader } from "../../client/browser"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { LOADING } from "../../lib/view/state"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import { ACCOUNTS, richBody } from "./cashflow-view.test-support"

beforeEach(() => replaceSnapshot({ ...DEMO, reads: { ...DEMO.reads, accounts: ACCOUNTS } }))
afterAll(() => snapshotLoader.replace(LOADING))

describe("the Cash flow names and table layout", () => {
	test("a Flow the plan labels is named so in the bands' accessible names and in the table", () => {
		const snapshot = structuredClone(DEMO)
		const doc = snapshot.reads.documents["base"]
		if (doc?.ok !== true) throw new Error("the Demo reads base")
		const salary = doc.data.scenario.document.flows.find((flow) => flow.id === "salary")
		if (salary === undefined) throw new Error("the Demo earns a salary")
		salary.displayLabel = "Your salary"
		replaceSnapshot({ ...snapshot, reads: { ...snapshot.reads, accounts: ACCOUNTS } })
		const body = richBody()
		expect(body).toContain('aria-label="Your salary, 120,000.00"')
		expect(body).toContain(">Your salary</span>")
		expect(body).not.toContain('aria-label="salary, 120,000.00"')
	})

	test("a Flow the plan does not label keeps its id, in code and in the bar's accessible name", () => {
		const snapshot = structuredClone(DEMO)
		const doc = snapshot.reads.documents["base"]
		if (doc?.ok !== true) throw new Error("the Demo reads base")
		const salary = doc.data.scenario.document.flows.find((flow) => flow.id === "salary")
		if (salary === undefined) throw new Error("the Demo earns a salary")
		delete salary.displayLabel
		replaceSnapshot({ ...snapshot, reads: { ...snapshot.reads, accounts: ACCOUNTS } })
		const body = richBody()
		expect(body).toContain('aria-label="salary, 120,000.00"')
		expect(body).toMatch(/<code[^>]*data-item="salary"[^>]*>salary<\/code>/)
	})

	test("the table's scroll box is a containing block, so a masked amount cannot widen the page", () => {
		expect(richBody()).toMatch(
			/<div class="relative max-w-full overflow-x-auto rounded-lg border border-border">\s*<table/,
		)
	})
})
