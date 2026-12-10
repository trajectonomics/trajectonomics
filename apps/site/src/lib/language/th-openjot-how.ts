import type { OpenJotHowWords } from "./openjot-dictionary"

/**
 * The Thai words of the OpenJot page's walkthrough: a slip becomes a record, then a summary.
 * The pictures are screenshots of the app Demo and carry sample data only, and say so under the steps (ADR 0053).
 */
export const THAI_OPENJOT_HOW: OpenJotHowWords = Object.freeze({
	howEyebrow: "วิธีใช้",
	howHeading: "สลิปกลายเป็นบัญชีรายจ่ายเอง",
	howLede: "โอนเหมือนเดิม ที่เหลือ OpenJot จดให้",
	howStepTitles: Object.freeze(["สลิปในอัลบั้มรูป", "จดเป็นรายการ แยกหมวดให้", "เห็นสรุปทันที"] as const),
	howStepCopies: Object.freeze([
		"OpenJot อ่าน QR และตัวหนังสือบนสลิปในเครื่อง เปิดอ่านย้อนหลังได้ถึง 1 ปี",
		"กฎร้านค้า 247 ข้อแยกหมวดให้ แก้หมวดครั้งเดียว ครั้งหน้า OpenJot จำเอง",
		"ยอดรวมตามหมวด และงบที่เหลือ บอกว่าใช้ได้อีกวันละเท่าไหร่",
	] as const),
	howStatValues: Object.freeze(["20", "1 ปี", "247", "0"] as const),
	howStatLabels: Object.freeze([
		"แอปธนาคารและวอลเล็ตที่อ่านสลิปได้",
		"ย้อนหลัง อ่านสลิปเก่าได้",
		"กฎแยกหมวดร้านค้าในตัว",
		"เซิร์ฟเวอร์เก็บข้อมูลการเงินของคุณ",
	] as const),
	howSampleNote: "ภาพหน้าจอจากแอปเดโม ใช้ข้อมูลตัวอย่าง",
	howSlipAlt: "หน้าจอข้อมูลของแอป: ปุ่มสแกนสลิปและนำเข้าจากรูปสลิปอยู่บนสุด",
	howRowsAlt: "รายการรายจ่ายที่แอปจดและแยกหมวดให้ พร้อมยอดเงินแต่ละรายการ",
	howSummaryAlt: "สรุปเดือนนี้เป็นแผนภาพตามหมวด พร้อมรายรับ รายจ่าย และยอดคงเหลือ",
})
