import type { OpenJotTestersWords } from "./openjot-dictionary"
import type { OpenJotTesterProgressWords } from "./openjot-words"

/** The Thai words of the OpenJot page's closed-test sign-up form (ADR 0040). */
export const THAI_OPENJOT_TESTERS: OpenJotTestersWords = Object.freeze({
	testersEyebrow: "ทดสอบแบบปิด",
	testersHeading: "ช่วยพา OpenJot ขึ้น Google Play",
	testerEmailLabel: "อีเมลบัญชี Google",
	testerEmailPlaceholder: "you@gmail.com",
	testerButton: "สมัครทดสอบ",
	testerNote: "ใช้ติดต่อเรื่องทดสอบเท่านั้น แล้วลบทิ้ง",
	testerPrivacyLink: "นโยบายความเป็นส่วนตัว",
	testerThanks: "ได้รับอีเมลแล้ว เหลืออีก 2 ขั้นตอน",
	testerError: "ส่งไม่สำเร็จ ตรวจอีเมลแล้วลองอีกครั้ง",
	testerGroupLink: "1. เข้ากลุ่มผู้ทดสอบ",
	testerOptInLink: "2. เป็นผู้ทดสอบใน Google Play",
	testerNewTabHint: " (เปิดในแท็บใหม่)",
	testerSameAccount: "ทั้ง 2 ขั้นตอนใช้บัญชี Google เดียวกับในมือถือ",
})

/** The Thai words of the tester goal counter in the hero's sign-up. */
export const THAI_OPENJOT_TESTER_PROGRESS: OpenJotTesterProgressWords = Object.freeze({
	testerProgressEyebrow: "ช่วยพา OpenJot ขึ้น Google Play",
	testerProgressCount: "{current} จาก {goal} คน",
	testerProgressAria: "{current} จาก {goal} คน",
})
