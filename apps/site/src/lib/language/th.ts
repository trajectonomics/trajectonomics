import type { LanguageEntry } from "./language"
import { THAI_CONSENT } from "./th-consent"
import { THAI_SECTIONS } from "./th-sections"

/** Thai: the Default Language; its home is a build path, not an address. */
export const THAI: LanguageEntry = Object.freeze({
	language: "th",
	buildPath: "th",
	locale: "th_TH",
	dictionary: Object.freeze({
		...THAI_SECTIONS,
		...THAI_CONSENT,
		documentTitle: "OpenRetire — แอปวางแผนเกษียณฟรี บนคอมพิวเตอร์",
		description:
			"OpenRetire แอปวางแผนเกษียณฟรีบนคอมพิวเตอร์ ใส่เงินเก็บกับรายจ่าย แล้วรู้ว่าหยุดทำงานได้เมื่อไหร่ ข้อมูลอยู่ในเครื่องคุณ ไม่ต้องสมัคร",
		languageName: "ไทย",
		languageSwitchLabel: "ไทย",
		languageMenuLabel: "ภาษา",
		menuLabel: "เมนู",
		shareMonths: Object.freeze([
			"ม.ค.",
			"ก.พ.",
			"มี.ค.",
			"เม.ย.",
			"พ.ค.",
			"มิ.ย.",
			"ก.ค.",
			"ส.ค.",
			"ก.ย.",
			"ต.ค.",
			"พ.ย.",
			"ธ.ค.",
		] as const),
		shareFreeLabel: "หยุดทำงานได้",
		shareChartAlt: "เส้นความมั่งคั่งสุทธิเป็นสีเทาช่วงที่ยังทำงาน แล้วเปลี่ยนเป็นสีส้มตั้งแต่ {date}: {free}",
		shareCaption: "แอปวางแผนเกษียณฟรี บนคอมพิวเตอร์",
		heroHeadingPrefix: "วางแผนเกษียณ",
		heroHeadingAccent: "ฟรี บนคอมพิวเตอร์",
		heroSubline: "ใส่เงินเก็บกับรายจ่าย แล้วรู้ว่าหยุดทำงานได้เมื่อไหร่ ข้อมูลอยู่ในเครื่องคุณ ไม่ต้องสมัคร",
		heroDownloadSoon: "ดาวน์โหลดได้เร็วๆ\u00A0นี้",
		factLabels: Object.freeze(["แอปบนคอมพิวเตอร์", "สกุลเงิน"] as const),
		factTexts: Object.freeze(["ดาวน์โหลดได้เร็วๆ นี้ ทำงานในเครื่องคุณ", "ตอนนี้ใช้ได้แค่เงินบาท"] as const),
		docsLink: "เอกสาร",
		blogLink: "บล็อก",
		dataLink: "ข้อมูล",
		openretireLink: "OpenRetire",
		openjotLink: "OpenJot",
		repoLinkLabel: "ดาวบน GitHub",
		licence: "AGPL-3.0-only",
		org: "trajectonomics",
		footerDisclaimer:
			"ยังอาจมีบั๊ก แอปคำนวณภาษีเฉพาะเมื่อคุณเปิดใช้ และทุกตัวเลขบอกไว้ว่ารวมภาษีแล้วหรือยัง ถ้าเจอบั๊ก แจ้งเราทาง GitHub แล้วเราจะรีบแก้",
		notFoundHeading: "ไม่พบหน้านี้",
		notFoundBody: "ลิงก์นี้อาจย้ายไปแล้ว หรือพิมพ์ผิด",
	}),
	ownerWritten: Object.freeze([] as const),
})
