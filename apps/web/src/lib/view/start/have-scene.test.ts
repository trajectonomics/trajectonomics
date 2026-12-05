import { describe, expect, test } from "bun:test"
import type { CurrencyTotal } from "../../contract"
import type { HaveAnswers, HaveRow } from "./have"
import { haveScene } from "./have-scene"

const TOTAL: CurrencyTotal = { currency: "THB", amount: "238000.00" }

const NAMES = { me: "Ton", partner: "Ploy" }

const ANSWERS: HaveAnswers = {
	listed: [
		{ id: "a-savings", name: "Savings", side: "have", amount: "120000.00", owner: "me" },
		{ id: "a-card", name: "Card", side: "owe", amount: "-12000.00", owner: "partner" },
	],
	rows: [{ key: "have-2", tile: "loan", name: "Car loan", value: "300000", owner: "shared" }],
}

describe("the Have & owe picture", () => {
	test("groups one bar per Account under its owner, assets right and debts left, each with its compact amount", () => {
		const scene = haveScene(ANSWERS, TOTAL, false, true, NAMES)
		expect(scene.groups).toEqual([
			{
				owner: "me",
				name: "Ton",
				bars: [
					{
						key: "a-savings",
						name: "Savings",
						amount: "฿120k",
						exact: "฿120,000.00",
						side: "have",
						size: 40,
					},
				],
			},
			{
				owner: "shared",
				name: "Shared",
				bars: [
					{
						key: "have-2",
						name: "Car loan",
						amount: "฿300k owed",
						exact: "฿300,000 owed",
						side: "owe",
						size: 100,
					},
				],
			},
			{
				owner: "partner",
				name: "Ploy",
				bars: [
					{
						key: "a-card",
						name: "Card",
						amount: "฿12k owed",
						exact: "฿12,000.00 owed",
						side: "owe",
						size: 4,
					},
				],
			},
		])
		expect(scene.overflow).toEqual([])
	})

	test("draws one group under the holder without a partner, its debts largest first", () => {
		const scene = haveScene(ANSWERS, TOTAL, false, false, NAMES)
		expect(scene.groups.map((group) => group.owner)).toEqual(["me"])
		expect(scene.groups[0]?.bars.map((bar) => bar.key)).toEqual(["a-savings", "have-2", "a-card"])
	})

	test("sizes a comma-typed amount exactly as the same digits without one", () => {
		const sizes = (value: string): Record<string, number> => {
			const rows: HaveRow[] = [
				{ key: "have-2", tile: "bank", name: "KBank", value, owner: "me" },
				{ key: "have-3", tile: "bank", name: "Other", value: "240000", owner: "me" },
			]
			const bars = haveScene({ listed: [], rows }, null, true, false, NAMES).groups[0]?.bars ?? []
			return Object.fromEntries(bars.map((bar) => [bar.key, bar.size]))
		}
		expect(sizes("120,000")).toEqual({ "have-2": 50, "have-3": 100 })
		expect(sizes("120000")).toEqual({ "have-2": 50, "have-3": 100 })
	})

	test("shows the CLI's own net worth only while nothing is unsaved", () => {
		expect(haveScene(ANSWERS, TOTAL, false, true, NAMES).netWorth).toBe("Net worth: ฿238,000.00")
		expect(haveScene(ANSWERS, TOTAL, false, true, NAMES).summary).toContain(
			"Net worth: ฿238,000.00",
		)
		expect(haveScene(ANSWERS, TOTAL, true, true, NAMES).netWorth).toBeNull()
		expect(haveScene(ANSWERS, null, false, true, NAMES).netWorth).toBeNull()
	})

	test("draws a listed asset left of the zero line when its value is negative, sized by the amount", () => {
		const scene = haveScene(
			{
				listed: [
					{ id: "a-fund", name: "Fund", side: "have", amount: "-9.58", owner: "me" },
					{ id: "a-bank", name: "Bank", side: "have", amount: "958.00", owner: "me" },
				],
				rows: [],
			},
			null,
			true,
			false,
			NAMES,
		)
		expect(scene.groups[0]?.bars).toEqual([
			{
				key: "a-bank",
				name: "Bank",
				amount: "฿958.00",
				exact: "฿958.00",
				side: "have",
				size: 100,
			},
			{
				key: "a-fund",
				name: "Fund",
				amount: "฿9.58 overdrawn",
				exact: "฿9.58 overdrawn",
				side: "owe",
				size: 1,
			},
		])
	})

	test("draws an overpaid listed liability right of the zero line, and an owed one left", () => {
		const scene = haveScene(
			{
				listed: [
					{ id: "a-owed", name: "Card", side: "owe", amount: "-50.00", owner: "me" },
					{ id: "a-over", name: "Loan", side: "owe", amount: "50.00", owner: "me" },
				],
				rows: [],
			},
			null,
			true,
			false,
			NAMES,
		)
		expect(scene.groups[0]?.bars).toEqual([
			{
				key: "a-over",
				name: "Loan",
				amount: "฿50.00 overpaid",
				exact: "฿50.00 overpaid",
				side: "have",
				size: 100,
			},
			{
				key: "a-owed",
				name: "Card",
				amount: "฿50.00 owed",
				exact: "฿50.00 owed",
				side: "owe",
				size: 100,
			},
		])
	})

	test("shortens a listed account and a typed row to one compact form, and keeps both exact amounts in the summary", () => {
		const scene = haveScene(
			{
				listed: [{ id: "a-bank", name: "Bank", side: "have", amount: "110000.00", owner: "me" }],
				rows: [{ key: "have-2", tile: "bank", name: "Cash", value: "110000", owner: "me" }],
			},
			null,
			true,
			false,
			NAMES,
		)
		expect(scene.groups[0]?.bars.map((bar) => bar.amount)).toEqual(["฿110k", "฿110k"])
		expect(scene.summary).toEqual(["Ton: Bank ฿110,000.00", "Ton: Cash ฿110,000"])
	})

	test("leaves a row with no name or amount off the picture", () => {
		const scene = haveScene(
			{
				listed: [{ ...ANSWERS.listed[0]!, amount: null }],
				rows: [{ key: "have-2", tile: "bank", name: "", value: "", owner: "me" }],
			},
			null,
			true,
			true,
			NAMES,
		)
		expect(scene.groups.flatMap((group) => group.bars)).toEqual([])
		expect(scene.netWorth).toBeNull()
	})

	test("draws a malformed typed amount as no bar rather than throwing", () => {
		const scene = haveScene(
			{ listed: [], rows: [{ ...ANSWERS.rows[0]!, value: "9000,50" }] },
			null,
			true,
			false,
			NAMES,
		)
		expect(scene.groups[0]?.bars).toEqual([])
	})
})
