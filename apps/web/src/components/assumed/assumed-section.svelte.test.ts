import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { preferences } from "../../client/preferences.svelte.js"
import { body, held, ITEMS } from "./section.test-support"

beforeAll(() => setTestUrl("http://127.0.0.1/projection/?scenario=base"))
afterAll(() => {
	setTestUrl("http://127.0.0.1/")
	preferences.hidden = false
})

describe("the Plan page's list of what a plan assumes", () => {
	test("draws nothing for an empty list, an older Snapshot or no plan", () => {
		for (const html of [body([]), body(undefined), body(ITEMS, null)]) {
			expect(html).not.toContain("<section")
		}
	})

	test("states the steps and their whys at the id Home's card links to", () => {
		const html = body(ITEMS)
		expect(html).toContain('id="assumed"')
		expect(html).toContain("Make this plan more accurate")
		const text = html.replaceAll(/<[^>]*>/g, "").replaceAll(/\s+/g, " ")
		expect(text).toContain("7 steps. Each one makes the figures closer to yours.")
		for (const sentence of [
			"Set the inflation rate this plan uses",
			"Set the growth rate for",
			"Set the interest rate",
			"Set the amount of",
			"Add a tax label to Condo rent",
			"Check whether you claim Life insurance premiums",
			"Confirm the tax figure this plan uses",
			"So the plan starts from your numbers.",
			"So its tax is counted.",
			"So the plan's tax is not higher than yours.",
			"So the tax matches this year's rules.",
		]) {
			expect(text).toContain(sentence)
		}
		expect(html).toContain("<ol")
		expect(html).not.toContain("<details")
	})

	test("links each kind to the page that changes it", () => {
		const html = body(ITEMS)
		for (const path of [
			"settings/assumptions",
			"assets-and-debts",
			"income",
			"settings/tax",
			"tax",
		]) {
			expect(html).toContain(`href="/${path}/?scenario=base"`)
		}
		expect(html).toContain(">Do this step →</a>")
	})

	test("names each item through the plan's names, and marks the CLI's note", () => {
		const html = body(ITEMS)
		expect(html).toContain('data-item="condo-rent"')
		expect(html).toContain(`data-item="${held.id}"`)
		expect(html).not.toContain(`>${held.id}<`)
		expect(html).not.toContain("lifeInsurance")
		expect(html).toMatch(/data-cli[^>]*>\s*Home-loan interest ceiling, baht\./)
	})

	test("masks an amount while amounts are hidden, and keeps the rest", () => {
		preferences.hidden = false
		expect(body(ITEMS)).toContain("52,000.00")
		preferences.hidden = true
		const html = body(ITEMS)
		expect(html).not.toContain("52,000")
		expect(html).not.toContain("52000")
		expect(html).toContain("amount hidden")
		expect(html).toContain("Set the inflation rate this plan uses")
		preferences.hidden = false
	})
})
