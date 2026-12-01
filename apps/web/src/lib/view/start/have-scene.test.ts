import { describe, expect, test } from "bun:test"
import type { CurrencyTotal } from "../../contract"
import type { HaveAnswers, HaveRow } from "./have"
import { HAVE_GROUP_CAP, haveScene } from "./have-scene"

const TOTAL: CurrencyTotal = { currency: "THB", amount: "238000.00" }

const ANSWERS: HaveAnswers = {
	listed: [
		{ id: "a-savings", name: "Savings", side: "have", amount: "120000.00", owner: "me" },
		{ id: "a-card", name: "Card", side: "owe", amount: "-12000.00", owner: "partner" },
	],
	rows: [{ key: "have-2", tile: "loan", name: "Car loan", value: "300000", owner: "shared" }],
}

/** A row of a type, named and valued in order, for the cap's tests. */
function asset(index: number): HaveRow {
	return {
		key: `have-${index}`,
		tile: "bank",
		name: `Asset ${index}`,
		value: String(index * 1000),
		owner: "me",
	}
}

function debt(index: number): HaveRow {
	return {
		key: `owe-${index}`,
		tile: "loan",
		name: `Debt ${index}`,
		value: String(index * 1000),
		owner: "me",
	}
}

describe("the Have & owe picture", () => {
	test("groups one bar per Account under its owner, assets up and debts down, each with its echo", () => {
		const scene = haveScene(ANSWERS, TOTAL, false, true)
		expect(scene.groups).toEqual([
			{
				owner: "me",
				bars: [{ key: "a-savings", text: "Savings ฿120,000.00", side: "have", size: 40 }],
			},
			{
				owner: "shared",
				bars: [{ key: "have-2", text: "Car loan ฿300,000 owed", side: "owe", size: 100 }],
			},
			{
				owner: "partner",
				bars: [{ key: "a-card", text: "Card ฿12,000.00 owed", side: "owe", size: 4 }],
			},
		])
		expect(scene.overflow).toEqual([])
	})

	test("draws one group under the holder without a partner", () => {
		const scene = haveScene(ANSWERS, TOTAL, false, false)
		expect(scene.groups.map((group) => group.owner)).toEqual(["me"])
		expect(scene.groups[0]?.bars.map((bar) => bar.key)).toEqual(["a-savings", "a-card", "have-2"])
	})

	test("sizes a comma-typed amount exactly as the same digits without one", () => {
		const sizes = (value: string): readonly number[] => {
			const rows: HaveRow[] = [
				{ key: "have-2", tile: "bank", name: "KBank", value, owner: "me" },
				{ key: "have-3", tile: "bank", name: "Other", value: "240000", owner: "me" },
			]
			return (haveScene({ listed: [], rows }, null, true, false).groups[0]?.bars ?? []).map(
				(bar) => bar.size,
			)
		}
		expect(sizes("120,000")).toEqual([50, 100])
		expect(sizes("120000")).toEqual([50, 100])
	})

	test("shows the CLI's own net worth only while nothing is unsaved", () => {
		expect(haveScene(ANSWERS, TOTAL, false, true).netWorth).toBe("Net worth: ฿238,000.00")
		expect(haveScene(ANSWERS, TOTAL, false, true).summary).toContain("Net worth: ฿238,000.00")
		expect(haveScene(ANSWERS, TOTAL, true, true).netWorth).toBeNull()
		expect(haveScene(ANSWERS, null, false, true).netWorth).toBeNull()
	})

	test("draws a listed asset below the ground when its value is negative, sized by the amount", () => {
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
		)
		expect(scene.groups[0]?.bars).toEqual([
			{ key: "a-bank", text: "Bank ฿958.00", side: "have", size: 100 },
			{ key: "a-fund", text: "Fund ฿9.58 overdrawn", side: "owe", size: 1 },
		])
	})

	test("draws an overpaid listed liability above the ground, and an owed one below", () => {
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
		)
		expect(scene.groups[0]?.bars).toEqual([
			{ key: "a-over", text: "Loan ฿50.00 overpaid", side: "have", size: 100 },
			{ key: "a-owed", text: "Card ฿50.00 owed", side: "owe", size: 100 },
		])
	})

	test("caps each side per group, lists the assets first and then the debts, and keeps a debt", () => {
		const rows = [
			...Array.from({ length: HAVE_GROUP_CAP + 2 }, (_, index) => asset(index + 1)),
			...Array.from({ length: HAVE_GROUP_CAP + 2 }, (_, index) => debt(index + 1)),
		]
		const scene = haveScene({ listed: [], rows }, null, true, false)
		expect(scene.groups[0]?.bars.filter((bar) => bar.side === "have")).toHaveLength(HAVE_GROUP_CAP)
		expect(scene.groups[0]?.bars.filter((bar) => bar.side === "owe")).toHaveLength(HAVE_GROUP_CAP)
		expect(scene.overflow).toEqual([
			"Asset 9 ฿9,000",
			"Asset 10 ฿10,000",
			"Debt 9 ฿9,000 owed",
			"Debt 10 ฿10,000 owed",
		])
	})

	test("never drops a debt because the assets filled their cap", () => {
		const rows = [
			...Array.from({ length: HAVE_GROUP_CAP + 1 }, (_, index) => asset(index + 1)),
			debt(1),
		]
		const group = haveScene({ listed: [], rows }, null, true, false).groups[0]
		expect(group?.bars.filter((bar) => bar.side === "owe")).toHaveLength(1)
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
		)
		expect(scene.groups[0]?.bars).toEqual([])
	})
})
