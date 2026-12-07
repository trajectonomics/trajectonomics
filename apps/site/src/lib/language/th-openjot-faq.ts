import type { OpenJotFaqWords } from "./openjot-dictionary"

/** The Thai FAQ of the OpenJot page, ported from the app's own landing page (ADR 0032). */
export const THAI_OPENJOT_FAQ: OpenJotFaqWords = Object.freeze({
	faqEyebrow: "คำถาม",
	faqHeading: "คำถามที่พบบ่อย",
	faqQuestions: Object.freeze([
		"MooJot เปลี่ยนชื่อเป็นอะไร",
		"ติดตั้งแอปยังไง",
		"ใช้กับ iPhone ได้ไหม",
		"ต้องต่ออินเทอร์เน็ตไหม",
		"เสียเงินไหม",
	] as const),
	faqAnswers: Object.freeze([
		"MooJot เปลี่ยนชื่อเป็น OpenJot แล้ว เป็นแอปเดิมจาก Trajectonomics",
		"สมัครทดสอบด้านบน แล้วเข้ากลุ่มผู้ทดสอบ กด “เป็นผู้ทดสอบ” ใน Google Play จากนั้นติดตั้ง OpenJot จาก Google Play ได้เลย",
		"ยังไม่ได้ ตอนนี้มีแค่ Android",
		"ไม่ต้อง การอ่านสลิปและการแยกหมวดทำในเครื่องทั้งหมด ถ้าต่อเน็ตอยู่ ML Kit ของ Google (ตัวช่วยอ่านภาษาอังกฤษบนสลิป) จะส่งสถิติการใช้งาน เช่น รุ่นมือถือและเวอร์ชันแอป ให้ Google โดยไม่ส่งรูปหรือข้อความบนสลิป และถ้าคุณเปิดส่งสถิติแบบไม่ระบุตัวตน (ไม่มีรายการหรือยอดเงิน) แอปจะส่งตอนต่อเน็ตเช่นกัน",
		"ไม่เสียเลย ไม่มีโฆษณา ไม่มีค่ารายเดือน และเป็นโอเพนซอร์สภายใต้สัญญาอนุญาต AGPL-3.0",
	] as const),
	faqAlternativeLink: "ใช้เหมียวจดอยู่ใช่ไหม ดู OpenJot ทางเลือกแทนเหมียวจด",
	faqComparisonLink: "อ่านบทความเทียบ OpenJot กับเหมียวจด",
})
