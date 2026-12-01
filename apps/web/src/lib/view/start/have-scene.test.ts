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

describe("the Have & owe picture", () => {
	test("groups one bar per Account under its owner, assets up and debts down, each with its echo", () => {
		const scene = haveScene(ANSWERS, TOTAL, false, true)
		expect(scene.groups).toEqual([
			{
				owner: "me",
				bars: [{ key: "a-savings", text: "Savings ฿120,000.00", side: "have", size: 40 }],
				more: [],
			},
			{
				owner: "shared",
				bars: [{ key: "have-2", text: "Car loan ฿300,000 owed", side: "owe", size: 100 }],
				more: [],
			},
			{
				owner: "partner",
				bars: [{ key: "a-card", text: "Card ฿12,000.00 owed", side: "owe", size: 4 }],
				more: [],
			},
		])
	})

	test("draws one group under the holder without a partner", () => {
		const scene = haveScene(ANSWERS, TOTAL, false, false)
		expect(scene.groups.map((group) => group.owner)).toEqual(["me"])
		expect(scene.groups[0]?.bars.map((bar) => bar.key)).toEqual(["a-savings", "a-card", "have-2"])
	})

	test("sizes a comma-typed amount exactly as the same digits without one", () => {
		const sizes = (value: string): readonly number[] => {
			const answers: HaveAnswers = {
				listed: [],
				rows: [
					{ key: "have-2", tile: "bank", name: "KBank", value, owner: "me" },
					{ key: "have-3", tile: "bank", name: "Other", value: "240000", owner: "me" },
				],
			}
			return (haveScene(answers, null, true, false).groups[0]?.bars ?? []).map((bar) => bar.size)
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

	test("puts the bars past the group's cap into its text list", () => {
		const rows: HaveRow[] = Array.from({ length: HAVE_GROUP_CAP + 2 }, (_, index) => ({
			key: `have-${index + 1}`,
			tile: "bank",
			name: `Account ${index + 1}`,
			value: String((index + 1) * 1000),
			owner: "me",
		}))
		const group = haveScene({ listed: [], rows }, null, true, false).groups[0]
		expect(group?.bars).toHaveLength(HAVE_GROUP_CAP)
		expect(group?.more).toEqual(["Account 9 ฿9,000", "Account 10 ฿10,000"])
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
