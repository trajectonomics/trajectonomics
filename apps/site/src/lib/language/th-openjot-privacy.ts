import type { OpenJotPrivacyWords } from "./openjot-dictionary"

/**
 * The Thai words of the OpenJot page's Privacy section: the app's own claims, in plain Thai. Every
 * claim the app makes is still stated, and nothing more (ADR 0032).
 */
export const THAI_OPENJOT_PRIVACY: OpenJotPrivacyWords = Object.freeze({
	privacyEyebrow: "ความเป็นส่วนตัว",
	privacyHeading: "เรื่องเงิน เป็นเรื่องของคุณ",
	privacyTitles: Object.freeze([
		"อยู่ในมือถือคุณ",
		"อ่านเฉพาะอัลบั้มสลิป",
		"ไม่ต้องสมัคร",
		"ไม่มีโฆษณา ไม่แอบเก็บข้อมูล",
	] as const),
	privacyCopies: Object.freeze([
		"รายการรายรับรายจ่ายเก็บในมือถือคุณ OpenJot ไม่ส่งไปไหน",
		"ถ้าคุณไม่เปลี่ยนการตั้งค่า แอปจะไม่เปิดรูปจากกล้อง ภาพหน้าจอ หรือไฟล์ในโฟลเดอร์ดาวน์โหลดเลย",
		"ไม่ต้องสมัคร ไม่ต้องล็อกอิน จะใช้บัญชี Trajectonomics ด้วยก็ได้",
		"OpenJot ส่งข้อมูลของคุณเมื่อคุณเลือกส่งเท่านั้น: สถิติแบบไม่ระบุตัวตน ความคิดเห็น หรือสลิปที่คุณดูแล้วและปิดข้อมูลไว้ และจะไม่ส่งรายการหรือยอดเงินเด็ดขาด ถ้าคุณติดตามการลงทุน แอปจะดาวน์โหลดรายการราคาสาธารณะ ซึ่งปิดได้ ส่วน ML Kit ของ Google ที่ช่วยอ่านภาษาอังกฤษบนสลิป จะส่งสถิติการใช้งานของตัวเองให้ Google แต่ไม่ส่งรูปหรือข้อความบนสลิป เว็บนี้ใช้คุกกี้เมื่อคุณอนุญาตเท่านั้น",
	] as const),
	privacyDetails: "รายละเอียด",
	privacyPolicyLink: "นโยบายความเป็นส่วนตัว",
	termsLink: "ข้อตกลงการใช้งาน",
	privacyContactLink: "ติดต่อเรื่องความเป็นส่วนตัว",
})
