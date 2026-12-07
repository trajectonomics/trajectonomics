import { describe, expect, it } from "bun:test"
import { drawableThai, escapeXml, STATEMENT_LINE_CHARS, statementLines } from "./statement"

describe("the lines a share image's statement is set on", () => {
	it("keeps a statement that fits on one line on one line", () => {
		expect(statementLines("Financial simulation software")).toEqual([
			"Financial simulation software",
		])
	})

	it("breaks at a space and never inside a word", () => {
		expect(statementLines("one two three four", 9)).toEqual(["one two", "three", "four"])
	})

	it("never lets a line carry more characters than the budget", () => {
		const text = "traj is free, open-source financial simulation software for AI agents"
		for (const line of statementLines(text))
			expect(line.length).toBeLessThanOrEqual(STATEMENT_LINE_CHARS)
	})

	it("keeps a word longer than the budget alone on its line rather than breaking it", () => {
		const word = "คือซอฟต์แวร์จำลองการเงินโอเพนซอร์สฟรีสำหรับ"
		expect(statementLines(`traj ${word} CLI`, 20)).toEqual(["traj", word, "CLI"])
	})

	it("keeps every word of a Thai statement, in order, and drops the whitespace runs", () => {
		const text = "traj คือซอฟต์แวร์จำลองการเงิน  ไม่มีแดชบอร์ด"
		expect(statementLines(text).join(" ")).toBe("traj คือซอฟต์แวร์จำลองการเงิน ไม่มีแดชบอร์ด")
	})

	it("starts a new line at each newline, even when the line has room", () => {
		expect(statementLines("See where your money goes,\nand when you can stop.")).toEqual([
			"See where your money goes,",
			"and when you can stop.",
		])
	})

	it("reads an empty statement as no lines", () => {
		expect(statementLines("   ")).toEqual([])
	})
})

describe("the characters XML cannot read", () => {
	it("escapes the five characters a sentence can carry", () => {
		expect(escapeXml("a & b < c > d \" e ' f")).toBe("a &amp; b &lt; c &gt; d &quot; e &apos; f")
	})

	it("leaves Thai text exactly as the Dictionary writes it", () => {
		expect(escapeXml("ไม่มีแดชบอร์ด")).toBe("ไม่มีแดชบอร์ด")
	})
})

describe("the Thai a share image draws", () => {
	it("draws SARA AM as NIKHAHIT then SARA AA", () => {
		expect(drawableThai("จำลอง")).toBe("จ\u0E4D\u0E32ลอง")
		expect(drawableThai("สำหรับ")).toBe("ส\u0E4D\u0E32หรับ")
	})

	it("keeps a tone mark between the two parts", () => {
		expect(drawableThai("น้ำ")).toBe("น\u0E4D\u0E49\u0E32")
	})

	it("leaves text without SARA AM unchanged", () => {
		expect(drawableThai("Trajectonomics — traj การเงิน")).toBe("Trajectonomics — traj การเงิน")
	})
})
