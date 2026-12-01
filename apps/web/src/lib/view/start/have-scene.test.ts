import { describe, expect, test } from "bun:test"
import type { CurrencyTotal } from "../../contract"
import type { HaveAnswers } from "./have"
import { haveScene } from "./have-scene"

const TOTAL: CurrencyTotal = { currency: "THB", amount: "238000.00" }

const ANSWERS: HaveAnswers = {
	listed: [
		{ id: "a-savings", name: "Savings", side: "have", amount: "120000.00", owner: "me" },
		{ id: "a-card", name: "Card", side: "owe", amount: "-12000.00", owner: "partner" },
	],
	rows: [{ key: "have-2", tile: "loan", name: "Car loan", value: "300000", owner: "shared" }],
}

describe("the Have & owe picture", () => {
	test("draws one bar per Account, assets up and debts down, each with its echo", () => {
		const scene = haveScene(ANSWERS, TOTAL, false)
		expect(scene.bars).toEqual([
			{ key: "a-savings", text: "Savings ฿120,000.00", side: "have", size: 40 },
			{ key: "a-card", text: "Card ฿12,000.00 owed", side: "owe", size: 4 },
			{ key: "have-2", text: "Car loan ฿300,000 owed", side: "owe", size: 100 },
		])
	})

	test("shows the CLI's own net worth only while nothing is unsaved", () => {
		expect(haveScene(ANSWERS, TOTAL, false).netWorth).toBe("Net worth: ฿238,000.00")
		expect(haveScene(ANSWERS, TOTAL, false).summary).toContain("Net worth: ฿238,000.00")
		expect(haveScene(ANSWERS, TOTAL, true).netWorth).toBeNull()
		expect(haveScene(ANSWERS, null, false).netWorth).toBeNull()
	})

	test("leaves a row with no name or no amount off the picture", () => {
		const scene = haveScene(
			{
				listed: [{ ...ANSWERS.listed[0]!, amount: null }],
				rows: [{ key: "have-2", tile: "bank", name: "", value: "", owner: "me" }],
			},
			null,
			true,
		)
		expect(scene.bars).toEqual([])
		expect(scene.netWorth).toBeNull()
	})

	test("draws a malformed typed amount as no bar rather than throwing", () => {
		const scene = haveScene(
			{ listed: [], rows: [{ ...ANSWERS.rows[0]!, value: "12,000" }] },
			null,
			true,
		)
		expect(scene.bars[0]?.size).toBe(0)
	})
})
