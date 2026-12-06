import { describe, expect, it } from "bun:test"
import { dictionaryFor, LANGUAGES } from "./languages"

describe("the strings the Dictionary states for its reader", () => {
	it("keeps the English sub-line and disclaimer the owner approved", () => {
		const english = dictionaryFor("en")
		expect(english.heroSubline).toBe(
			"Enter your savings and spending, and see when you can stop working. Your data stays on your computer, with no sign-up.",
		)
		expect(english.footerDisclaimer).toBe(
			"A bug is still possible. Tax is included only when you turn it on, and every figure says whether it includes tax. If you find a bug, report it on GitHub and we will fix it as soon as we can.",
		)
	})

	it("keeps the Thai sub-line and disclaimer the owner approved", () => {
		const thai = dictionaryFor("th")
		expect(thai.heroSubline).toBe(
			"ใส่เงินเก็บกับรายจ่าย แล้วรู้ว่าหยุดทำงานได้เมื่อไหร่ ข้อมูลอยู่ในเครื่องคุณ ไม่ต้องสมัคร",
		)
		expect(thai.featureTitles[3]).toBe("ข้อมูลอยู่ในเครื่องคุณ")
		expect(thai.featureCopies[3]).toBe(
			"ข้อมูลทั้งหมดอยู่ในไฟล์เดียวบนคอมพิวเตอร์ของคุณ ไม่ต้องสมัคร ไม่ต้องใช้คลาวด์",
		)
		expect(thai.footerDisclaimer).toBe(
			"ยังอาจมีบั๊ก แอปคำนวณภาษีเฉพาะเมื่อคุณเปิดใช้ และทุกตัวเลขบอกไว้ว่ารวมภาษีแล้วหรือยัง ถ้าเจอบั๊ก แจ้งเราทาง GitHub แล้วเราจะรีบแก้",
		)
	})

	it("keeps the share card's caption the owner approved, in every Language", () => {
		expect(dictionaryFor("en").shareCaption).toBe("Free retirement planner for your desktop")
		expect(dictionaryFor("th").shareCaption).toBe("แอปวางแผนเกษียณฟรี บนคอมพิวเตอร์")
	})

	it("puts a no-break space before นี้ in the Thai download status, so it never starts a line", () => {
		const status = dictionaryFor("th").heroDownloadSoon
		expect(status).toContain("ๆ\u00A0นี้")
		expect(status).not.toContain("ๆ นี้")
	})

	it("states the two plain facts in the footer, in every Language", () => {
		for (const { language, dictionary } of LANGUAGES) {
			expect({ language, labels: dictionary.factLabels.length }).toEqual({ language, labels: 2 })
			expect({ language, texts: dictionary.factTexts.length }).toEqual({ language, texts: 2 })
		}
		const english = dictionaryFor("en")
		expect(english.factTexts[0]).toContain("coming soon")
		expect(english.factTexts[1]).toContain("baht")
	})

	it("makes no claim about a result that the app's own output does not carry", () => {
		for (const { language, dictionary } of LANGUAGES) {
			const assumptions = dictionary.featureCopies.some((text) => /assum|สมมติฐาน/.test(text))
			expect({ language, assumptions }).toEqual({ language, assumptions: false })
		}
		expect(dictionaryFor("en").featureCopies[0]).toBe(
			"Every figure shows the date of the data behind it and the app version that worked it out, so you can check it any time.",
		)
		expect(dictionaryFor("th").featureCopies[0]).toBe(
			"ทุกตัวเลขบอกว่าคำนวณจากข้อมูลวันไหน ด้วยแอปเวอร์ชันไหน จะตรวจย้อนหลังก็ได้ทุกเมื่อ",
		)
	})
})
