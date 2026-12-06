import { describe, expect, test } from "bun:test"
import { abbreviate } from "./abbreviate"
import { formatArgv } from "./argv"
import { formatDate, formatMonth, periodWords } from "./date"
import { AMOUNT_MASK, draftAfterInput, maskedDraft, maskMoney } from "./mask"
import { formatMoney } from "./money"
import { formatShare } from "./share"

describe("formatMoney", () => {
	test("groups the digits of a negative amount and uses the true minus sign", () => {
		expect(formatMoney("-1234567.50")).toBe("−1,234,567.50")
	})

	test("keeps a short amount ungrouped and its two places as given", () => {
		expect(formatMoney("12.00")).toBe("12.00")
		expect(formatMoney("-0.50")).toBe("−0.50")
	})

	test("groups an amount of exactly one thousand", () => {
		expect(formatMoney("1000.00")).toBe("1,000.00")
	})

	test("returns a string that is not a decimal as it came", () => {
		expect(formatMoney("1,000.00")).toBe("1,000.00")
		expect(formatMoney("")).toBe("")
	})
})

describe("formatDate and formatMonth", () => {
	test("prints a calendar date as day, month and year", () => {
		expect(formatDate("2026-10-31")).toBe("31 Oct 2026")
		expect(formatDate("2026-02-01")).toBe("1 Feb 2026")
	})

	test("refuses to print a date that is not a calendar day, and returns it as it came", () => {
		expect(formatDate("2026-13-01")).toBe("2026-13-01")
		expect(formatDate("2026-02-31")).toBe("2026-02-31")
		expect(formatDate("2024-02-29")).toBe("29 Feb 2024")
		expect(formatDate("tomorrow")).toBe("tomorrow")
	})

	test("prints the month of a date", () => {
		expect(formatMonth("2026-10-31")).toBe("Oct 2026")
	})

	test("prints a month on its own, and refuses a month that is not one", () => {
		expect(formatMonth("1990-06")).toBe("Jun 1990")
		expect(formatMonth("1990-13")).toBe("1990-13")
		expect(formatMonth("June")).toBe("June")
	})
})

describe("periodWords", () => {
	test("names a whole calendar year by its year", () => {
		expect(periodWords("2026-01-01", "2026-12-31")).toBe("2026")
	})

	test("names a fiscal year that is not a calendar year by its range", () => {
		expect(periodWords("2026-04-01", "2027-03-31")).toBe("1 Apr 2026 – 31 Mar 2027")
	})

	test("names a part of a year by its range, and leaves a date that is not a day as it came", () => {
		expect(periodWords("2026-01-01", "2026-06-30")).toBe("1 Jan 2026 – 30 Jun 2026")
		expect(periodWords("2026-01-01", "later")).toBe("1 Jan 2026 – later")
	})
})

describe("formatArgv", () => {
	test("starts with openretire and leaves plain arguments bare", () => {
		expect(formatArgv(["doctor", "--as-of", "2026-10-31", "--json"])).toBe(
			"openretire doctor --as-of 2026-10-31 --json",
		)
	})

	test("keeps the stdin marker bare", () => {
		expect(formatArgv(["projection", "run", "--carry-in", "-"])).toBe(
			"openretire projection run --carry-in -",
		)
	})

	test("single-quotes an argument with a space, and escapes a quote inside one", () => {
		expect(formatArgv(["tx", "list", "--memo", "rent in May"])).toBe(
			"openretire tx list --memo 'rent in May'",
		)
		expect(formatArgv(["--memo", "it's"])).toBe("openretire --memo 'it'\\''s'")
	})

	test("quotes an empty argument so a person can see it", () => {
		expect(formatArgv(["--name", ""])).toBe("openretire --name ''")
	})
})

describe("abbreviate", () => {
	test("abbreviates millions and thousands to one decimal place", () => {
		expect(abbreviate(1200000)).toBe("1.2M")
		expect(abbreviate(250000)).toBe("250k")
		expect(abbreviate(1500)).toBe("1.5k")
	})

	test("leaves a small value as a plain number", () => {
		expect(abbreviate(0)).toBe("0")
		expect(abbreviate(250)).toBe("250")
	})

	test("prints a negative value with the true minus sign", () => {
		expect(abbreviate(-2000000)).toBe("−2M")
	})

	test("refuses a value that is not finite", () => {
		expect(() => abbreviate(Number.NaN)).toThrow(RangeError)
	})
})

describe("maskMoney", () => {
	test("hides the digits of a positive amount behind the mask alone", () => {
		expect(maskMoney("1,082,000.00")).toBe(AMOUNT_MASK)
	})

	test("keeps the sign of a negative amount in front of the mask", () => {
		expect(maskMoney("−184,000.00")).toBe(`−${AMOUNT_MASK}`)
		expect(maskMoney("-184000.00")).toBe(`−${AMOUNT_MASK}`)
	})
})

describe("draftAfterInput", () => {
	test("keeps the held draft when Undo puts the mask back, and takes the digits a person types", () => {
		expect(draftAfterInput("6000", AMOUNT_MASK)).toBe("6000")
		expect(draftAfterInput("6000", `−${AMOUNT_MASK}`)).toBe("6000")
		expect(draftAfterInput("6000", "7000")).toBe("7000")
		expect(draftAfterInput("", "12")).toBe("12")
	})
})

describe("maskedDraft", () => {
	test("keeps the draft a masked Undo restores, and holds it for the Redo", () => {
		expect(maskedDraft("6000", null, AMOUNT_MASK, "historyUndo")).toEqual({
			draft: "6000",
			undone: ["6000"],
		})
	})

	test("takes the text an Undo restores, and keeps what it took away", () => {
		expect(maskedDraft("8800", null, "", "historyUndo")).toEqual({ draft: "", undone: ["8800"] })
		expect(maskedDraft("8800", null, "8800", "historyUndo")).toEqual({
			draft: "8800",
			undone: ["8800"],
		})
	})

	test("puts back only the draft its Undo took away, so a Redo never doubles an amount", () => {
		expect(maskedDraft("", ["8800"], "8800", "historyRedo")).toEqual({
			draft: "8800",
			undone: null,
		})
		expect(maskedDraft("8800", ["8800"], "88008800", "historyRedo")).toEqual({
			draft: "8800",
			undone: null,
		})
		expect(maskedDraft("8800", null, "88008800", "historyRedo")).toEqual({
			draft: "8800",
			undone: null,
		})
	})

	test("drops the Redo a new edit replaces, and keeps the mask out of the draft", () => {
		expect(maskedDraft("8800", ["8800"], "88001", "insertText")).toEqual({
			draft: "88001",
			undone: null,
		})
		expect(maskedDraft("6000", null, AMOUNT_MASK, "insertFromPaste")).toEqual({
			draft: "6000",
			undone: null,
		})
	})

	test("two Undos then two Redos restore both drafts", () => {
		const undoneOnce = maskedDraft("880012", null, "8800", "historyUndo")
		const undoneTwice = maskedDraft(undoneOnce.draft, undoneOnce.undone, "", "historyUndo")
		const redoneOnce = maskedDraft(undoneTwice.draft, undoneTwice.undone, "8800", "historyRedo")
		const redoneTwice = maskedDraft(redoneOnce.draft, redoneOnce.undone, "880012", "historyRedo")
		expect(redoneTwice.draft).toBe("880012")
	})

	test("a new edit drops every undone draft, so no Redo brings one back", () => {
		const undoneOnce = maskedDraft("880012", null, "8800", "historyUndo")
		const undoneTwice = maskedDraft(undoneOnce.draft, undoneOnce.undone, "", "historyUndo")
		const edited = maskedDraft(undoneTwice.draft, undoneTwice.undone, "5", "insertText")
		const redone = maskedDraft(edited.draft, edited.undone, "880012", "historyRedo")
		expect(edited).toEqual({ draft: "5", undone: null })
		expect(redone.draft).toBe("5")
	})
})

describe("formatShare", () => {
	test("writes basis points as a percentage with two places", () => {
		expect(formatShare(8730)).toBe("87.30%")
		expect(formatShare(10000)).toBe("100.00%")
		expect(formatShare(5)).toBe("0.05%")
		expect(formatShare(0)).toBe("0.00%")
	})
})
