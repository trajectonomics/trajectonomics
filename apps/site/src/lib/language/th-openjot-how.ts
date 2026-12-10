import type { OpenJotHowWords } from "./openjot-dictionary"

/**
 * The Thai words of the OpenJot page's walkthrough: a slip becomes a record, then a summary.
 * The pictures carry sample data only, and say so under the steps (ADR 0053).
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
	howSlipTitle: "โอนสำเร็จ",
	howSlipAmount: "฿30.00",
	howSlipTo: "ร้านข้าวมันไก่",
	howSlipMeta: "12 ต.ค. · 12:14 น. · เลขที่รายการ 0153•••X7Q",
	howRowNames: Object.freeze(["กาแฟ Cafe Amazon", "ข้าวมันไก่", "BTS"] as const),
	howRowCategories: Object.freeze(["เครื่องดื่ม", "อาหาร", "เดินทาง"] as const),
	howRowAmounts: Object.freeze(["−฿65", "−฿30", "−฿44"] as const),
	howSummaryTitle: "เดือนนี้ใช้ไป",
	howSummaryTotal: "฿8,450",
	howBarLabels: Object.freeze(["อาหาร", "เดินทาง", "เครื่องดื่ม"] as const),
	howBarValues: Object.freeze(["38%", "24%", "12%"] as const),
	howStatValues: Object.freeze(["20", "1 ปี", "247", "0"] as const),
	howStatLabels: Object.freeze([
		"แอปธนาคารและวอลเล็ตที่อ่านสลิปได้",
		"ย้อนหลัง อ่านสลิปเก่าได้",
		"กฎแยกหมวดร้านค้าในตัว",
		"เซิร์ฟเวอร์เก็บข้อมูลการเงินของคุณ",
	] as const),
	howSampleNote: "ภาพจำลองจากข้อมูลตัวอย่าง",
	howSlipAlt: "สลิปโอนเงินตัวอย่าง: โอนสำเร็จ 30 บาท ไปร้านข้าวมันไก่",
	howRowsAlt: "รายการตัวอย่างสามรายการที่แอปจดและแยกหมวดให้แล้ว",
	howSummaryAlt: "สรุปยอดใช้จ่ายเดือนนี้ แยกตามหมวดเป็นแท่ง",
})
