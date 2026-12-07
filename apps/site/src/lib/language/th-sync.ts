import type { SyncDictionary, SyncLanguageEntry } from "./sync-dictionary"

/** The Thai words of the Sync page (#971). */
const THAI_SYNC_DICTIONARY: SyncDictionary = Object.freeze({
	documentTitle: "OpenRetire Sync — ข้อมูลเงินของคุณ ตรงกันทุกอุปกรณ์",
	description:
		"ซิงก์ที่เข้ารหัสตั้งแต่ต้นทางถึงปลายทางสำหรับ OpenRetire เร็วๆ นี้ ฿99 ต่อเดือน หรือ ฿990 ต่อปี ฟรี 2 เดือน เข้ารายชื่อรอฟรี",
	heroHeadingPrefix: "ข้อมูลเงินของคุณ",
	heroHeadingAccent: "ตรงกันทุกอุปกรณ์",
	heroSubline:
		"OpenRetire และ OpenJot ใช้ฟรีตลอด Sync ทำให้ข้อมูลเงินของคุณตรงกันทั้งบนโน้ตบุ๊กและมือถือ โดยที่เราอ่านไม่ได้",
	comingSoon: "เร็วๆ นี้",
	encryptedLabel: "เข้ารหัสต้นทางถึงปลายทาง",
	pictureAlt:
		"Sync เป็นคลาวด์ที่ล็อกไว้ด้านบน ส่งข้อมูลจากโน้ตบุ๊กเครื่องหนึ่งลงไปยังโน้ตบุ๊กอีกเครื่องที่ใช้ OpenRetire และมือถือสองเครื่องที่ใช้ OpenJot",
	pictureCaption: "บัญชีเดียว ทุกอุปกรณ์",
	priceMonthlyUnit: "+ VAT / เดือน",
	priceYearlyLead: "หรือ ",
	priceYearlyUnit: " + VAT / ปี · ",
	priceYearlyFree: "ฟรี 2 เดือน",
	pricingEyebrow: "ราคา",
	pricingHeading: "เลือกแพ็กของคุณ",
	pricingPlanName: "Sync",
	pricingIncludes: Object.freeze([
		"ทุกคอมพิวเตอร์และมือถือของคุณ",
		"OpenRetire และ OpenJot ตรงกันเสมอ",
		"เข้ารหัสต้นทางถึงปลายทาง",
		"วางแผนให้ทดลองใช้ฟรี 7 วันตอนเปิดใช้",
	] as const),
	founderPlanName: "Founding Member",
	founderSeats: "20 ที่นั่ง",
	founderLede: "สนับสนุนผู้ก่อตั้งให้ทำ OpenRetire ได้เต็มเวลา",
	founderIncludes: Object.freeze([
		"ทุกอย่างใน Sync",
		"คุยกับผู้ก่อตั้งเดือนละครั้ง ความเห็นของคุณได้ก่อน",
		"ได้ลองฟีเจอร์ใหม่ก่อนใคร",
		"บทบาท Founding Member ใน Discord",
	] as const),
	founderCta: "ขอที่นั่งผู้ก่อตั้ง",
	founderNote: "เปิดให้สมัครหลัง Sync เปิดตัว เราจะอีเมลแจ้งคุณ",
	pricingSelfHost: "อยากใช้เซิร์ฟเวอร์ของคุณเอง?",
	waitlistCta: "เข้ารายชื่อรอ (ฟรี)",
	waitlistNote: "เราอีเมลถึงคุณครั้งเดียวตอนเปิดใช้",
	selfHostCta: "ติดตั้งเองฟรี",
	featuresEyebrow: "ทำไมต้อง Sync",
	featuresHeading: "ข้อมูลของคุณ อยู่กับคุณ",
	featureTitles: Object.freeze([
		"เราอ่านข้อมูลของคุณไม่ได้",
		"ใช้ได้ทุกอุปกรณ์ของคุณ",
		"เครื่องหาย ข้อมูลไม่หาย",
		"รันเองได้ฟรี",
	] as const),
	featureCopies: Object.freeze([
		"ข้อมูลถูกล็อกบนเครื่องคุณก่อนส่งออก เราเก็บได้แค่ฉบับที่ล็อกไว้",
		"จดบนมือถือด้วย OpenJot วางแผนบนโน้ตบุ๊กด้วย OpenRetire ข้อมูลตรงกันเสมอ",
		"เข้าสู่ระบบบนเครื่องใหม่ด้วยรหัสผ่านหรือกุญแจกู้คืน",
		"เซิร์ฟเวอร์ Sync เป็นโอเพนซอร์ส ติดตั้งเองได้ด้วย Docker",
	] as const),
	faqEyebrow: "คำถาม",
	faqHeading: "ก่อนเข้ารายชื่อรอ",
	faqQuestions: Object.freeze([
		"Sync ต่างจาก OpenRetire ยังไง",
		"คุณอ่านข้อมูลของฉันได้ไหม",
		"ถ้าลืมรหัสผ่านทำยังไง",
		"เปิดใช้เมื่อไหร่",
		"มีทดลองใช้ฟรีไหม",
		"ราคารวม VAT หรือยัง",
		"รันเซิร์ฟเวอร์เองได้ไหม",
	] as const),
	faqAnswers: Object.freeze([
		"OpenRetire ใช้ฟรีบนคอมพิวเตอร์เครื่องเดียว Sync คือบริการเสริมแบบเสียเงินที่ทำให้หลายเครื่องตรงกัน",
		"ไม่ได้ ข้อมูลถูกเข้ารหัสบนเครื่องคุณก่อนส่ง และมีแค่คุณที่ถือกุญแจ",
		"ใช้กุญแจกู้คืน ถ้าหายทั้งสองอย่าง เราช่วยกู้ข้อมูลไม่ได้ เพราะเราอ่านมันไม่ได้",
		"เรากำลังสร้างอยู่ เข้ารายชื่อรอแล้วเราจะอีเมลบอกครั้งเดียวตอนพร้อม",
		"มี เราวางแผนให้ทดลองใช้ฟรี 7 วันตอนเปิดใช้",
		"ยังไม่รวม VAT 7% ซึ่งจะบวกเพิ่มตอนชำระเงิน",
		"ได้ เซิร์ฟเวอร์จะเป็นโอเพนซอร์ส ติดตั้งเองฟรีด้วย Docker",
	] as const),
	closingEyebrow: "รายชื่อรอ",
	closingHeading: "เป็นคนแรกที่ได้ใช้ Sync",
	closingLede: "เข้าร่วมฟรี เราอีเมลบอกครั้งเดียว",
})

/** Thai's Sync page: the Language's own build path under `sync/`. */
export const THAI_SYNC: SyncLanguageEntry = Object.freeze({
	language: "th",
	buildPath: "th",
	dictionary: THAI_SYNC_DICTIONARY,
})
