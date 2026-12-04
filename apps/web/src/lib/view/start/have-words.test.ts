import { describe, expect, test } from "bun:test"
import {
	HAVE_WORDS,
	haveAmount,
	haveEcho,
	haveNameTaken,
	haveNextLabel,
	listedAmount,
	listedValue,
	netWorthLine,
	owedAmount,
	ownedLine,
	removeAccountName,
} from "./have-words"

describe("step Have & owe's words", () => {
	// Dropping the sign from the choice of words says "Still owed" for an overpaid debt.
	test("state a listed value by its sign: worth, overdrawn, still owed, overpaid", () => {
		expect(listedValue("250000.00", "have")).toBe("Worth today ฿250,000.00")
		expect(listedValue("-9.58", "have")).toBe("Overdrawn ฿9.58")
		expect(listedValue("-12000.00", "owe")).toBe("Still owed ฿12,000.00")
		expect(listedValue("200.00", "owe")).toBe("Overpaid ฿200.00")
	})

	test("state a zero in its Account's ordinary words, with no minus sign", () => {
		expect(listedValue("0.00", "have")).toBe("Worth today ฿0.00")
		expect(listedValue("-0.00", "have")).toBe("Worth today ฿0.00")
		expect(listedValue("0.00", "owe")).toBe("Still owed ฿0.00")
	})

	test("show a typed bar's amount compact, with the Thai baht sign, and owed after a debt's", () => {
		expect(haveAmount("120000.00", "have")).toEqual({
			compact: "฿120k",
			exact: "฿120,000.00",
		})
		expect(haveAmount("300000", "owe")).toEqual({ compact: "฿300k owed", exact: "฿300,000 owed" })
		expect(owedAmount("-12000.00")).toBe("12000.00")
		expect(owedAmount("12000.00")).toBe("12000.00")
	})

	test("show a listed bar's amount compact by its sign: an overdrawn asset, an overpaid debt, and a zero", () => {
		expect(listedAmount("120000.00", "have")).toEqual({
			compact: "฿120k",
			exact: "฿120,000.00",
		})
		expect(listedAmount("-9.58", "have")).toEqual({
			compact: "฿9.58 overdrawn",
			exact: "฿9.58 overdrawn",
		})
		expect(listedAmount("-12000.00", "owe")).toEqual({
			compact: "฿12k owed",
			exact: "฿12,000.00 owed",
		})
		expect(listedAmount("50.00", "owe")).toEqual({
			compact: "฿50.00 overpaid",
			exact: "฿50.00 overpaid",
		})
		expect(listedAmount("0.00", "owe")).toEqual({ compact: "฿0.00 owed", exact: "฿0.00 owed" })
	})

	// Principle 8: the picture truncates toward zero, so it never states more than the CLI did.
	test("truncate a compact amount toward zero, never up", () => {
		expect(haveAmount("999999.99", "have")).toEqual({
			compact: "฿999k",
			exact: "฿999,999.99",
		})
	})

	test("echo a bar by its name and amount, and say whose a line is", () => {
		expect(haveEcho("Car loan", "฿300,000 owed")).toBe("Car loan ฿300,000 owed")
		expect(ownedLine("Ton", "Savings ฿1.00")).toBe("Ton: Savings ฿1.00")
	})

	test("state the CLI's net worth line and the next step's label", () => {
		expect(netWorthLine("238000.00")).toBe("Net worth: ฿238,000.00")
		expect(haveNextLabel(true)).toBe(HAVE_WORDS.nextTax)
		expect(haveNextLabel(false)).toBe(HAVE_WORDS.nextStop)
	})

	test("name a repeated name and a Remove button with its row and owner", () => {
		expect(haveNameTaken("Cash")).toBe(
			"There is already an account called Cash. Pick another name.",
		)
		expect(removeAccountName("Car loan", "Shared")).toBe("Remove Car loan of Shared")
		expect(removeAccountName("", "You")).toBe("Remove account of You")
	})
})
