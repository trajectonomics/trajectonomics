import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { snapshotLoader } from "../../client/browser"
import { editSession } from "../../client/edit.svelte.js"
import { LOADING } from "../../lib/view/state"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import WithdrawalsBody from "./WithdrawalsBody.svelte"

/** The page at one viewing month, as the route renders it. */
const page = (month: string) =>
	render(WithdrawalsBody, {
		props: { snapshot: DEMO, scenario: "base", month, terms: "both", onTerms: () => {} },
	}).body

/** The table rows the page marked as the Rule year on screen. */
function markedRows(body: string): string[] {
	return (body.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) ?? []).filter((row) =>
		row.includes('aria-current="date"'),
	)
}

beforeEach(() => snapshotLoader.replace(LOADING))
afterEach(() => {
	editSession.token = null
	editSession.error = null
})

describe("the Withdrawals page at a viewing month (web ADR 0033)", () => {
	test("a month before the first Rule year shows its first year, marked, with the sentence", () => {
		const body = page("2026-10")
		expect(body).toContain("862k")
		expect(body).toContain("From Jun 2050, 3.99% of your savings.")
		expect(body).toContain("The rule starts in Jun 2050, so this is its first year.")
		const marked = markedRows(body)
		expect(marked).toHaveLength(1)
		expect(marked[0]).toContain("1 Jun 2050")
		expect(marked[0]).toContain("Viewing")
	})

	test("a month in a middle Rule year shows and marks that year, with no sentence", () => {
		const body = page("2051-06")
		expect(body).toContain("888k")
		expect(body).toContain("From Jun 2051, 4.39% of your savings.")
		expect(body).not.toContain("The rule starts")
		const marked = markedRows(body)
		expect(marked).toHaveLength(1)
		expect(marked[0]).toContain("1 Jun 2051")
	})

	test("a month in the last Rule year shows and marks it, its row carrying the mark's own classes", () => {
		const body = page("2053-12")
		expect(body).toContain("763k")
		expect(body).toContain("From Jun 2053, 4.35% of your savings.")
		expect(body).not.toContain("The rule starts")
		const marked = markedRows(body)
		expect(marked).toHaveLength(1)
		expect(marked[0]).toContain("1 Jun 2053")
		expect(marked[0], "the mark's left border").toContain("border-l-4")
		expect(marked[0], "the mark's weight").toContain("font-semibold")
	})
})
