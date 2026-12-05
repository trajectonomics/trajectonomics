import { describe, expect, test } from "bun:test"
import { AMOUNT_MASK } from "../../format"
import { moneyDraft } from "./field"

describe("a money field's draft", () => {
	test("with Hide amounts off, a mask in the input never becomes the draft", () => {
		expect(moneyDraft("6000", null, AMOUNT_MASK, "historyUndo", false)).toEqual({
			draft: "6000",
			undone: null,
		})
		expect(moneyDraft("6000", null, `−${AMOUNT_MASK}`, "insertFromPaste", false)).toEqual({
			draft: "6000",
			undone: null,
		})
	})

	test("with Hide amounts off, typed digits become the draft and drop an undone one", () => {
		expect(moneyDraft("6000", ["9000"], "7000", "insertText", false)).toEqual({
			draft: "7000",
			undone: null,
		})
	})

	test("with Hide amounts on, a masked Undo keeps the draft and holds it for its Redo", () => {
		expect(moneyDraft("6000", null, AMOUNT_MASK, "historyUndo", true)).toEqual({
			draft: "6000",
			undone: ["6000"],
		})
	})
})
