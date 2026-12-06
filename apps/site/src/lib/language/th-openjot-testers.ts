import type { OpenJotTestersWords } from "./openjot-dictionary"
import type { OpenJotTesterProgressWords } from "./openjot-words"

/** The Thai words of the OpenJot page's closed-test sign-up form (ADR 0040). */
export const THAI_OPENJOT_TESTERS: OpenJotTestersWords = Object.freeze({
	testersEyebrow: "รับสมัครผู้ทดสอบ",
	testersHeading: "ช่วยพา OpenJot ขึ้น Google Play",
	testersLede: "Google Play กำหนดให้มีกลุ่มทดสอบก่อน สมัครด้วยอีเมลบัญชี Google ที่ใช้บนมือถือ Android ของคุณ",
	testerStepTitles: Object.freeze(["ใส่อีเมล", "กดเข้าร่วม 2 ปุ่ม", "อยู่ต่อ 14 วัน"] as const),
	testerStepCopies: Object.freeze([
		"ใช้บัญชี Google เดียวกับบนมือถือ Android",
		"เข้ากลุ่มผู้ทดสอบ แล้วกดสมัครเป็นผู้ทดสอบบน Google Play",
		"ติดตั้งจาก Google Play และอยู่ในกลุ่มทดสอบต่อไป",
	] as const),
	testerEmailLabel: "อีเมลบัญชี Google",
	testerEmailPlaceholder: "you@gmail.com",
	testerButton: "สมัครทดสอบ",
	testerNote: "เราใช้อีเมลนี้เพื่อติดต่อคุณเรื่องการทดสอบเท่านั้น และจะลบเมื่อการทดสอบจบ หรือเร็วกว่านั้นเมื่อคุณขอ",
	testerPrivacyLink: "นโยบายความเป็นส่วนตัว",
	testerThanks: "ได้รับอีเมลแล้ว เหลืออีก 2 ขั้นตอน",
	testerError: "ส่งไม่สำเร็จ ตรวจอีเมลแล้วลองอีกครั้ง",
	testerGroupLink: "1. เข้ากลุ่มผู้ทดสอบ",
	testerOptInLink: "2. สมัครทดสอบบน Google Play",
	testerSameAccount: "ใช้บัญชี Google เดียวกับบนมือถือ Android ทั้งสองขั้นตอน",
	testerHeroLink: "สมัครเป็นผู้ทดสอบ",
})

/** The Thai words of the hero's tester goal counter. */
export const THAI_OPENJOT_TESTER_PROGRESS: OpenJotTesterProgressWords = Object.freeze({
	testerProgressEyebrow: "ช่วยพา OpenJot ขึ้น Play Store",
	testerProgressCount: "{current} จาก {goal} คน",
	testerProgressAria: "{current} จาก {goal} คน",
	testerProgressRemaining: "อีก {remaining} คน แล้ว OpenJot จะได้ขึ้น Play Store",
	testerProgressReached: "ครบ {goal} คนแล้ว OpenJot ขึ้น Play Store ได้",
})
