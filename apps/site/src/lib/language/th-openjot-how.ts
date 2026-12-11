import type { OpenJotHowWords } from "./openjot-dictionary"

/**
 * The Thai words of the OpenJot page's walkthrough: a slip becomes a record, then a summary.
 * The pictures are screenshots of the app Demo, cut on the app's own borders, carrying sample data
 * only, and say so under the steps (ADR 0053). Each step's sentence states only what its picture shows.
 */
export const THAI_OPENJOT_HOW: OpenJotHowWords = Object.freeze({
	howEyebrow: "วิธีใช้",
	howHeading: "สลิปกลายเป็นบัญชีรายจ่ายเอง",
	howLede: "โอนเหมือนเดิม ที่เหลือ OpenJot จดให้",
	howStepTitles: Object.freeze(["สลิปในอัลบั้มรูป", "จดเป็นรายการ แยกหมวดให้", "เห็นสรุปทันที"] as const),
	howStepCopies: Object.freeze([
		"ทางเข้าสแกนจากอัลบั้มมีสองทาง: สแกนสลิป หรือนำเข้ารูปสลิป",
		"รายจ่ายวันนี้ แต่ละรายการแยกหมวดให้แล้ว",
		"ยอดรวมแยกตามหมวด เห็นภาพรวมทันที",
	] as const),
	howSampleNote: "ภาพหน้าจอจากแอปเดโม ใช้ข้อมูลตัวอย่าง",
	howSlipAlt:
		"หน้าจอข้อมูลของแอป: ปุ่มสแกนสลิปและนำเข้ารูปสลิปอยู่บนสุด ถัดลงมาเป็นแถววิธีใช้งาน บัญชี ซิงค์ ธีมสีและหน้าตา และตั้งค่าปฏิทิน แล้วแถวสแกนสลิปและธนาคารด้านล่าง",
	howRowsAlt: "รายการวันนี้ที่แอปแยกหมวดให้ พร้อมยอดเงินแต่ละรายการ",
	howSummaryAlt:
		"ยอดรวมและแผนภาพสัดส่วนรายจ่ายตามหมวด โดยมีแท็บตามหมวดหมู่และตามป้ายกำกับด้านล่าง พร้อมรายการหมวดยอดนิยมใต้แท็บ",
})
