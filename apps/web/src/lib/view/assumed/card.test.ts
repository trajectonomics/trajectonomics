import { describe, expect, test } from "bun:test"
import { assumedCard } from "./card"
import { DOCUMENT, filled, ONE_OF_EACH } from "./fixtures.test-support"
import { assumedGroups } from "./groups"

const card = (items: typeof ONE_OF_EACH, search = "") =>
	assumedCard(items, assumedGroups(items, DOCUMENT, search), search)

describe("Home's card of what a plan assumes", () => {
	test("is not drawn for a plan that assumes nothing", () => {
		expect(card([])).toBeNull()
	})

	test("counts the steps, not the items", () => {
		const items = [filled("accounts.cash.rate", 0), filled("accounts.fund.rate", 0)]
		expect(card(items)?.count).toBe(1)
		expect(card(items)?.sentences).toHaveLength(1)
		expect(card(items)?.more).toBe(0)
	})

	test("names three steps at most, the first groups' actions, then counts the rest", () => {
		const view = card(ONE_OF_EACH)
		expect(view?.count).toBe(7)
		expect(view?.sentences.map((sentence) => sentence.text)).toEqual([
			"Set the inflation rate this plan uses",
			"Set the growth rate for {name}",
			"Set the interest rate {name} charges",
		])
		expect(view?.more).toBe(4)
	})

	test("links to the list on the Plan page, with the query before the fragment", () => {
		expect(card(ONE_OF_EACH)?.href).toBe("/projection/#assumed")
		expect(card(ONE_OF_EACH, "?scenario=trial")?.href).toBe("/projection/?scenario=trial#assumed")
	})
})
