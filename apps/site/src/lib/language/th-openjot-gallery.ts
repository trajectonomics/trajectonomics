import type { OpenJotGalleryWords } from "./openjot-dictionary"

/**
 * The Thai words of the OpenJot page's screen gallery: six more screens whole, in a strip
 * after the walkthrough — the wallet, debts, the By Tag and Compare summaries, and the record
 * sheet by hand and edited (ADR 0053, as amended 2026-12-12). Each sentence states only what
 * its picture shows; the shots carry sample data, as the walkthrough's note says.
 */
export const THAI_OPENJOT_GALLERY: OpenJotGalleryWords = Object.freeze({
	galleryEyebrow: "ในแอป",
	galleryHeading: "อีกหกหน้าจอ",
	galleryLede: "ส่วนที่เหลือของแอป ในหกหน้าจอ",
	galleryTitles: Object.freeze([
		"กระเป๋าเงิน",
		"ยืม–ให้ยืม",
		"ตามแท็ก",
		"เปรียบเทียบ",
		"จดเอง",
		"นอกงบ",
	] as const),
	galleryCopies: Object.freeze([
		"บัญชีธนาคาร อีวอลเล็ต บิตคอยน์ และกองทุนของคุณ อยู่ในลิสต์เดียว",
		"ยอดที่เขาติดเราอยู่ด้านบน จ่ายคืนแล้วปิดยอดได้ทันที",
		"ยอดรวมเดือนเดียวกัน แยกตามแท็ก #trip และ #bigspending",
		"แท่งรายจ่าย 6 เดือน เดือนนี้เป็นสีส้ม",
		"ไม่มีสลิป จดจำนวน หมวด และแท็กเอง คิดเลขให้ด้วย",
		"รายการที่ตีตรานอกงบ พร้อมบันทึกว่าใครจ่ายคืน",
	] as const),
	galleryShotAlts: Object.freeze([
		"หน้ากระเป๋าเงิน: สินทรัพย์รวม แล้วตามด้วยบิตคอยน์ใน Bitkub บัญชี Kasikornbank กองทุน Finnomena ธนาคารไทยพาณิชย์ และเงินสด",
		"หน้าหนี้สิน: ยอดที่เขาติดเรา 1,700 บาท พร้อมรายการ Office และ Ann แต่ละรายการมีปุ่มทำเครื่องหมายจ่ายครบ",
		"หน้าสรุปในแท็บตามแท็ก: แผนภูมิแบบกล่องของเดือน และแท็กด้านล่าง #trip และ #bigspending พร้อมจำนวนเงิน",
		"หน้าสรุปในแท็บเปรียบเทียบ: ค่าเฉลี่ยรายจ่าย และแท่งรายเดือน 6 เดือน ตั้งแต่กรกฎาคมถึงธันวาคม เดือนธันวาคมเป็นสีส้ม",
		"แผ่นจดรายการใหม่: แท็บรายจ่าย ช่องจำนวนเงิน ตัวเลือกหมวด ชิปแท็ก และแป้นตัวเลขที่มีปุ่มบวก คูณ และเท่ากับ",
		"รายการรายจ่ายที่กำลังแก้ไข: 640 บาท หมวดบันเทิง แท็ก ธนาคารไทยพาณิชย์ ตีตราไม่อยู่ในงบ พร้อมตัวเลือกให้ใครสักคนจ่ายคืน",
	] as const),
})
