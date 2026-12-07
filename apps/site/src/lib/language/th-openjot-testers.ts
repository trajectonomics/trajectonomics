import type { OpenJotTestersWords } from "./openjot-dictionary"
import type { OpenJotTesterProgressWords } from "./openjot-words"

/** The Thai words of the OpenJot page's closed-test sign-up form (ADR 0040). */
export const THAI_OPENJOT_TESTERS: OpenJotTestersWords = Object.freeze({
	testersEyebrow: "รับสมัครผู้ทดสอบ",
	testersHeading: "ช่วยพา OpenJot ขึ้น Google Play",
	testersLede: "Google Play ให้แอปใหม่ผ่านการทดสอบก่อน สมัครด้วยอีเมล Google ที่ใช้ในมือถือ Android",
	testerStepTitles: Object.freeze(["ใส่อีเมล", "กดเข้าร่วม 2 ปุ่ม", "อยู่ในกลุ่ม 14 วัน"] as const),
	testerStepCopies: Object.freeze([
		"ใช้บัญชี Google เดียวกับที่ใช้ในมือถือ",
		"เข้ากลุ่มผู้ทดสอบ แล้วกด “เป็นผู้ทดสอบ” ใน Google Play",
		"ติดตั้งแอปจาก Google Play และอย่าออกจากกลุ่ม",
	] as const),
	testerEmailLabel: "อีเมลบัญชี Google",
	testerEmailPlaceholder: "you@gmail.com",
	testerButton: "สมัครทดสอบ",
	testerNote: "เราใช้อีเมลนี้ติดต่อเรื่องการทดสอบเท่านั้น และจะลบทิ้งเมื่อทดสอบเสร็จ หรือทันทีที่คุณขอ",
	testerPrivacyLink: "นโยบายความเป็นส่วนตัว",
	testerThanks: "ได้รับอีเมลแล้ว เหลืออีก 2 ขั้นตอน",
	testerError: "ส่งไม่สำเร็จ ตรวจอีเมลแล้วลองอีกครั้ง",
	testerGroupLink: "1. เข้ากลุ่มผู้ทดสอบ",
	testerOptInLink: "2. เป็นผู้ทดสอบใน Google Play",
	testerNewTabHint: " (เปิดในแท็บใหม่)",
	testerSameAccount: "ทั้ง 2 ขั้นตอนใช้บัญชี Google เดียวกับในมือถือ",
	testerHeroLink: "สมัครเป็นผู้ทดสอบ",
})

/** The Thai words of the tester goal counter in the testers section. */
export const THAI_OPENJOT_TESTER_PROGRESS: OpenJotTesterProgressWords = Object.freeze({
	testerProgressEyebrow: "ช่วยพา OpenJot ขึ้น Google Play",
	testerProgressCount: "{current} จาก {goal} คน",
	testerProgressAria: "{current} จาก {goal} คน",
	testerProgressRemaining: "ขาดอีก {remaining} คน OpenJot ก็ขึ้น Google Play ได้",
	testerProgressReached: "ครบ {goal} คนแล้ว OpenJot ขึ้น Google Play ได้",
})
