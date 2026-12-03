import type { OrgDictionary } from "./org-dictionary"

/** The Thai words of the organisation's home (ADR 0045). */
export const THAI_ORG: OrgDictionary = Object.freeze({
	documentTitle: "Trajectonomics — เครื่องมือการเงินฟรีและโอเพนซอร์ส",
	description:
		"Trajectonomics สร้างเครื่องมือการเงินฟรีและโอเพนซอร์ส: OpenRetire บอกว่าคุณหยุดทำงานได้เมื่อไร และ OpenJot บันทึกว่าเงินไปไหน",
	heroEyebrow: "Trajectonomics",
	heroHeadingPrefix: "ตัดสินใจเรื่องเงิน",
	heroHeadingAccent: "อย่างมีข้อมูล",
	heroSubline:
		"เราสร้างเครื่องมือการเงินฟรีและโอเพนซอร์สที่ตอบคำถามเรื่องเงินของคุณจริงๆ ไม่ต้องมีบัญชี ไม่มีค่าสมัคร และข้อมูลอยู่บนเครื่องของคุณ",
	heroCta: "ดูผลิตภัณฑ์ของเรา",
	productsEyebrow: "ผลิตภัณฑ์",
	productsHeading: "สองเครื่องมือ หนึ่งคำถามต่อเครื่องมือ",
	productsLede: "แต่ละตัวตอบคำถามเรื่องเงินข้อหนึ่ง และทั้งคู่เก็บข้อมูลของคุณไว้กับคุณ",
	openRetireName: "OpenRetire",
	openRetireQuestion: "ฉันหยุดทำงานได้เมื่อไหร่",
	openRetireLine: "แอปเดสก์ท็อป CLI และสกิลเอเจนต์ที่ฉายภาพการเงินของคุณไปถึงวันที่หยุดทำงานได้",
	openRetirePlatforms: "เดสก์ท็อป · CLI · เอเจนต์ AI",
	openRetireStatus: "ดาวน์โหลดเดสก์ท็อปเร็วๆ นี้ · CLI ใช้ได้วันนี้",
	openRetireImageAlt:
		"หน้าวัน FI ของแอปเดสก์ท็อป: วันที่คุณหยุดทำงานได้ กราฟมูลค่าสุทธิข้างหลัง และวันที่อ่านข้อมูลกับเวอร์ชันเอนจินที่สร้างตัวเลขนี้",
	openRetireLink: "ดู OpenRetire",
	openRetireDemoLink: "ลองเดโมสด",
	openJotName: "OpenJot",
	openJotQuestion: "เงินของฉันไปไหน?",
	openJotLine: "แอป Android ฟรีและโอเพนซอร์สที่อ่านสลิปธนาคารไทยและเปลี่ยนเป็นบันทึกรายจ่าย",
	openJotPlatforms: "Android",
	openJotStatus: "กำลังทดสอบแบบปิดสำหรับ Google Play · รับสมัครผู้ทดสอบ",
	openJotImageAlt: "หน้าหลัก: ไทม์ไลน์รายจ่ายของวัน แต่ละรายการมีหมวดหมู่",
	openJotLink: "ดู OpenJot",
	buildEyebrow: "หลักการ",
	buildHeading: "เราสร้างอย่างไร",
	buildTitles: Object.freeze([
		"แสดงที่มาของตัวเลข",
		"ผลลัพธ์เดิมทุกครั้ง",
		"ข้อมูลอยู่บนเครื่อง",
		"โอเพนซอร์ส",
	] as const),
	buildCopies: Object.freeze([
		"ทุกการฉายภาพ การเปรียบเทียบ และผล FI มาจากเอนจิน traj — ตรวจวันที่อ่านข้อมูล เวอร์ชัน และสถานการณ์ใน JSON ได้ทุกเมื่อ",
		"ตัวเลขเดิม คำตอบเดิม ทั้งแอปเดสก์ท็อปและ traj ไม่เรียกโมเดลมาคำนวณแผนของคุณ ทุกผลจึงทำซ้ำได้",
		"ทำงานบนเดสก์ท็อปของคุณ โดยเก็บบัญชีแยกประเภทไว้ในไฟล์เดียวบนเครื่อง ไม่มีบัญชี ไม่ถูกล็อกไว้กับคลาวด์ ไม่มีค่าสมัคร",
		"ฟรีและใช้สัญญาอนุญาต AGPL-3.0 อ่านโค้ดของแอปเดสก์ท็อปและเอนจินที่คำนวณอนาคตของคุณได้",
	] as const),
	openEyebrow: "โอเพนซอร์ส",
	openHeading: "สร้างอย่างเปิดเผย",
	openLede: "โค้ด ข้อมูล และการตัดสินใจเป็นสาธารณะ ทุกหน้าที่คุณอ่านจึงเป็นหน้าที่คุณตรวจสอบได้",
	openDataLink: "การใช้งาน นับแบบเปิดเผย",
	openBlogLink: "บล็อก",
	openDocsLink: "เอกสาร",
	shareStatement: "ตัดสินใจเรื่องเงินอย่างมีข้อมูล OpenRetire และ OpenJot",
})
