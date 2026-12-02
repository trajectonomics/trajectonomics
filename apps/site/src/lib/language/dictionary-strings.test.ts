import { describe, expect, it } from "bun:test"
import { releaseFor } from "../site/release-snapshot"
import { dictionaryFor, LANGUAGES } from "./languages"

/** The release strings the committed Release snapshot derives, in the Language the repositories write. */
const RELEASE = releaseFor("en")

describe("the strings the Dictionary states for its reader", () => {
	it("keeps the English sub-line and disclaimer the owner approved", () => {
		const english = dictionaryFor("en")
		expect(english.heroSubline).toBe(
			"Free, open-source financial simulation on your desktop — local-first, no accounts, no subscriptions. Also ships as the traj CLI and AI agent skills.",
		)
		// The owner settled the disclaimer on 2026-11-18: it opens at the bug clause, with no version and no stability claim.
		expect(english.footerDisclaimer).toBe(
			"A bug is still possible. Tax is applied only when you ask for it, and every figure says whether it includes tax. Trust the figures traj returns. If you find a bug, open an issue on https://github.com/trajectonomics/trajectonomics/tree/main/apps/cli and we will update it as soon as we can.",
		)
	})

	it("keeps the Thai sub-line and disclaimer the owner approved", () => {
		const thai = dictionaryFor("th")
		expect(thai.heroSubline).toBe(
			"จำลองการเงินโอเพนซอร์สฟรีบนเดสก์ท็อปของคุณ — ข้อมูลอยู่บนเครื่อง ไม่ต้องสร้างบัญชี ไม่ต้องสมัครสมาชิก และยังใช้ได้ผ่าน traj CLI กับสกิล AI",
		)
		// Feature 03's copy says something its title does not (#108).
		expect(thai.featureTitles[3]).toBe("ทำงานบนเครื่องคุณ")
		expect(thai.featureCopies[3]).toBe(
			"รันบนเดสก์ท็อป โดยเก็บบัญชีไว้ในไฟล์เดียวบนเครื่องคุณ ไม่ต้องสร้างบัญชี ไม่ผูกกับคลาวด์ ไม่ต้องสมัครสมาชิก",
		)
		expect(thai.footerDisclaimer).toBe(
			"ยังอาจมีบั๊ก ระบบจะคำนวณภาษีเมื่อคุณขอเท่านั้น และทุกตัวเลขบอกว่ารวมภาษีหรือไม่ เชื่อตัวเลขที่ traj ส่งกลับ หากพบบั๊ก ให้เปิด issue ที่ https://github.com/trajectonomics/trajectonomics/tree/main/apps/cli แล้วเราจะอัปเดตโดยเร็ว",
		)
	})

	it("keeps the share card's caption the owner approved, in every Language", () => {
		expect(dictionaryFor("en").shareCaption).toBe(
			"Open-source financial simulation for your desktop",
		)
		expect(dictionaryFor("th").shareCaption).toBe("ซอฟต์แวร์จำลองการเงินโอเพนซอร์ส สำหรับเดสก์ท็อป")
	})

	it("states the three plain facts in the footer, in every Language", () => {
		for (const { language, dictionary } of LANGUAGES) {
			expect({ language, labels: dictionary.factLabels.length }).toEqual({ language, labels: 3 })
			expect({ language, texts: dictionary.factTexts.length }).toEqual({ language, texts: 3 })
		}
		const english = dictionaryFor("en")
		expect(english.factTexts[0]).toContain("coming soon")
		expect(english.factTexts[1]).toContain("baht")
		expect(english.factTexts[2]).toContain("100 MB")
	})

	it("names the release the Release snapshot records, in every Language", () => {
		for (const entry of LANGUAGES) {
			expect({ language: entry.language, version: entry.dictionary.heroVersion }).toEqual({
				language: entry.language,
				version: RELEASE.heroVersion,
			})
			expect({ language: entry.language, line: entry.dictionary.releaseLine }).toEqual({
				language: entry.language,
				line: RELEASE.releaseLine,
			})
		}
	})

	it("makes no claim about a result that the CLI's output does not carry", () => {
		for (const { language, dictionary } of LANGUAGES) {
			const assumptions = dictionary.featureCopies.some((text) => /assum|สมมติฐาน/.test(text))
			expect({ language, assumptions }).toEqual({ language, assumptions: false })
		}
		expect(dictionaryFor("en").featureCopies[0]).toBe(
			"Every projection, comparison and FI result comes from the traj engine — inspect its as-of date, version and scenario in JSON anytime.",
		)
		expect(dictionaryFor("th").featureCopies[0]).toBe(
			"ทุกการคาดการณ์ การเปรียบเทียบ และผล FI มาจากเอนจิน traj — ตรวจวันที่ตั้งต้น เวอร์ชัน และสถานการณ์ใน JSON ได้ทุกเมื่อ",
		)
	})
})
