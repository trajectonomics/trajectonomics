import { describe, expect, test } from "bun:test"
import type { AssumedItem } from "../../contract"
import {
	allowance,
	DOCUMENT,
	filled,
	ONE_OF_EACH,
	taxFigure,
	unlabelled,
} from "./fixtures.test-support"
import { assumedGroups } from "./groups"

const groups = (items: readonly AssumedItem[], search = "") =>
	assumedGroups(items, DOCUMENT, search)

/** Each step's action, its subject's id and its why. */
const said = (items: readonly AssumedItem[]) =>
	groups(items).map(({ key, sentence }) => [
		key,
		sentence.subject?.id ?? null,
		sentence.text,
		sentence.why,
	])

describe("the action of each step", () => {
	test("names the item in the middle of the action when the step holds one", () => {
		expect(said(ONE_OF_EACH)).toEqual([
			[
				"inflation",
				null,
				"Set the inflation rate this plan uses",
				"So the plan starts from your numbers.",
			],
			[
				"account-rates",
				"cash",
				"Set the growth rate for {name}",
				"So the plan starts from your numbers.",
			],
			[
				"debt-rates",
				"car-loan",
				"Set the interest rate {name} charges",
				"So the plan starts from your numbers.",
			],
			["amounts", "salary", "Set the amount of {name}", "So the plan starts from your numbers."],
			["unlabelled", "salary", "Add a tax label to {name}", "So its tax is counted."],
			[
				"allowances",
				null,
				"Check whether you claim Life insurance premiums",
				"So the plan's tax is not higher than yours.",
			],
			[
				"tax-figures",
				null,
				"Confirm the tax figure this plan uses",
				"So the tax matches this year's rules.",
			],
		])
	})

	test("counts the items when it holds more, and tells alike rates apart from differing ones", () => {
		const items = [
			filled("accounts.cash.rate", 0),
			filled("accounts.fund.rate", 0),
			filled("accounts.car-loan.rate", 500),
			filled("accounts.card.rate", 500),
			filled("flows.salary.amount", "1.00"),
			filled("flows.rent.amount", "2.00"),
			unlabelled("salary"),
			unlabelled("rent"),
			allowance("lifeInsurance"),
			allowance("thaiEsg"),
			taxFigure("a.b", "One."),
			taxFigure("a.c", "Two."),
		]
		expect(said(items)).toEqual([
			[
				"account-rates",
				null,
				"Set the growth rate for 2 accounts",
				"So the plan starts from your numbers.",
			],
			[
				"debt-rates",
				null,
				"Set the interest rate 2 debts charge",
				"So the plan starts from your numbers.",
			],
			[
				"amounts",
				null,
				"Set the amounts of 2 incomes and expenses",
				"So the plan starts from your numbers.",
			],
			["unlabelled", null, "Add a tax label to 2 incomes", "So their tax is counted."],
			[
				"allowances",
				null,
				"Check which of 2 tax allowances you claim",
				"So the plan's tax is not higher than yours.",
			],
			[
				"tax-figures",
				null,
				"Confirm the 2 tax figures this plan uses",
				"So the tax matches this year's rules.",
			],
		])
	})

	test("asks for the rates of Accounts and debts that differ", () => {
		const items = [
			filled("accounts.cash.rate", 0),
			filled("accounts.fund.rate", 200),
			filled("accounts.car-loan.rate", 500),
			filled("accounts.card.rate", 1600),
		]
		expect(said(items)).toEqual([
			[
				"account-rates",
				null,
				"Set the growth rates for 2 accounts",
				"So the plan starts from your numbers.",
			],
			[
				"debt-rates",
				null,
				"Set the interest rates 2 debts charge",
				"So the plan starts from your numbers.",
			],
		])
	})

	test("never shows an allowance's class key, even for a class the page has no words for", () => {
		const [group] = groups([allowance("someNewClass")])
		expect(group?.sentence.text).toBe("Check whether you claim A tax allowance")
		expect(group?.lines.map((line) => line.text)).toEqual(["A tax allowance"])
	})

	test("gives every step a why that starts with So", () => {
		for (const group of groups(ONE_OF_EACH)) {
			expect(group.sentence.why).toMatch(/^So /)
		}
	})

	test("carries no money and no id, and leaves the item to be named by the page", () => {
		for (const { sentence } of groups(ONE_OF_EACH)) {
			expect(sentence.text).not.toContain("52000")
			expect(sentence.text).not.toMatch(/\b(cash|car-loan|salary|lifeInsurance)\b/)
		}
	})
})

describe("the lines and links of each group", () => {
	test("lists the groups in the page's order whatever order the items come in", () => {
		expect(groups([...ONE_OF_EACH].reverse()).map((group) => group.key)).toEqual(
			groups(ONE_OF_EACH).map((group) => group.key),
		)
	})

	test("links each group, or each amount, to the page that changes it", () => {
		const items = [...ONE_OF_EACH, filled("flows.rent.amount", "2.00")]
		const links = groups(items).map((group) => [
			group.key,
			group.link === null ? group.lines.map((line) => line.link?.href) : group.link.href,
		])
		expect(links).toEqual([
			["inflation", "/settings/assumptions/"],
			["account-rates", "/settings/assumptions/"],
			["debt-rates", "/assets-and-debts/"],
			["amounts", ["/income/", "/expenses/"]],
			["unlabelled", "/income/"],
			["allowances", "/settings/tax/"],
			["tax-figures", "/tax/"],
		])
		expect(groups(items).at(-1)?.link?.label).toBe("See tax")
	})

	test("keeps the address's query on every link", () => {
		const hrefs = groups(ONE_OF_EACH, "?scenario=trial").flatMap((group) => [
			...(group.link === null ? [] : [group.link.href]),
			...group.lines.flatMap((line) => (line.link === undefined ? [] : [line.link.href])),
		])
		expect(hrefs).toHaveLength(7)
		for (const href of hrefs) expect(href).toEndWith("?scenario=trial")
	})

	test("gives money to the amount lines alone, and a value to Keep to what the template wrote", () => {
		const lines = groups(ONE_OF_EACH).flatMap((group) => group.lines)
		expect(lines.flatMap((line) => line.amount ?? [])).toEqual([
			{ value: "52000.00", currency: "THB" },
		])
		expect(lines.flatMap((line) => line.keep?.path ?? [])).toEqual([
			"economy.inflation",
			"accounts.cash.rate",
			"accounts.car-loan.rate",
			"flows.salary.amount",
		])
	})

	test("prints a tax figure's note as the CLI's own words", () => {
		const [group] = groups([taxFigure("a.b", "Home-loan interest ceiling, baht.")])
		expect(group?.lines).toEqual([
			{ key: "a.b", text: "Home-loan interest ceiling, baht.", cli: true },
		])
	})
})
