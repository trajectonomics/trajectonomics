import { describe, expect, test } from "bun:test"
import {
	HAVE_WORDS,
	haveEcho,
	haveNameTaken,
	haveNextLabel,
	listedEcho,
	netWorthLine,
	owedAmount,
	removeAccountName,
	stillOwed,
	worthToday,
} from "./have-words"

describe("step Have & owe's words", () => {
	test("show a value with the Thai baht sign and a debt without its minus", () => {
		expect(worthToday("250000.00")).toBe("Worth today ฿250,000.00")
		expect(stillOwed("-12000.00")).toBe("Still owed ฿12,000.00")
		expect(owedAmount("-12000.00")).toBe("12000.00")
		expect(owedAmount("12000.00")).toBe("12000.00")
	})

	test("echo a bar with owed after a debt's amount", () => {
		expect(haveEcho("Savings", "120000.00", "have")).toBe("Savings ฿120,000.00")
		expect(haveEcho("Car loan", "300000", "owe")).toBe("Car loan ฿300,000 owed")
	})

	test("echo a listed bar by its sign: an overdrawn asset, an overpaid debt, and a zero", () => {
		expect(listedEcho("Savings", "120000.00", "have")).toBe("Savings ฿120,000.00")
		expect(listedEcho("Fund", "-9.58", "have")).toBe("Fund ฿9.58 overdrawn")
		expect(listedEcho("Card", "-12000.00", "owe")).toBe("Card ฿12,000.00 owed")
		expect(listedEcho("Loan", "50.00", "owe")).toBe("Loan ฿50.00 overpaid")
		expect(listedEcho("Loan", "0.00", "owe")).toBe("Loan ฿0.00 owed")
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
