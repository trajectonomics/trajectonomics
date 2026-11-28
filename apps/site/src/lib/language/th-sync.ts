import type { SyncDictionary, SyncLanguageEntry } from "./sync-dictionary"

/** The Thai words of the Sync page (#971). */
const THAI_SYNC_DICTIONARY: SyncDictionary = Object.freeze({
	documentTitle: "traj Sync — ข้อมูลเงินของคุณ ตรงกันทุกเครื่อง",
	description:
		"ซิงก์ที่เข้ารหัสตั้งแต่ต้นทางถึงปลายทางสำหรับ traj เร็วๆ นี้ ฿99 ต่อเดือน หรือ ฿990 ต่อปี ฟรี 2 เดือน เข้ารายชื่อรอฟรี",
	heroHeadingPrefix: "ข้อมูลเงินของคุณ",
	heroHeadingAccent: "ตรงกันทุกเครื่อง",
	heroSubline: "traj ใช้ฟรีตลอด Sync ทำให้ข้อมูลของคุณตรงกันทุกคอมพิวเตอร์ โดยที่เราอ่านไม่ได้",
	comingSoon: "เร็วๆ นี้",
	encryptedLabel: "เข้ารหัสต้นทางถึงปลายทาง",
	pictureAlt: "คอมพิวเตอร์สองเครื่องเชื่อมกันด้วยเส้นทางที่เข้ารหัสผ่านแม่กุญแจ",
	pictureCaption: "เข้ารหัสก่อนออกจากเครื่อง",
	priceMonthlyUnit: "+ VAT / เดือน",
	priceYearlyLead: "หรือ ",
	priceYearlyUnit: " + VAT / ปี · ",
	priceYearlyFree: "ฟรี 2 เดือน",
	waitlistCta: "เข้ารายชื่อรอ (ฟรี)",
	waitlistNote: "เราอีเมลถึงคุณครั้งเดียวตอนเปิดใช้",
	selfHostCta: "ติดตั้งเองฟรี",
	featuresEyebrow: "ทำไมต้อง Sync",
	featuresHeading: "ข้อมูลของคุณ อยู่กับคุณ",
	featureTitles: Object.freeze([
		"เราอ่านข้อมูลของคุณไม่ได้",
		"ใช้ได้ทุกคอมพิวเตอร์ของคุณ",
		"เครื่องหาย ข้อมูลไม่หาย",
		"รันเองได้ฟรี",
	] as const),
	featureCopies: Object.freeze([
		"ข้อมูลถูกล็อกบนเครื่องคุณก่อนส่งออก เราเก็บได้แค่ฉบับที่ล็อกไว้",
		"บันทึกเครื่องหนึ่ง วางแผนอีกเครื่อง traj ตรงกันเสมอ",
		"เข้าสู่ระบบบนเครื่องใหม่ด้วยรหัสผ่านหรือกุญแจกู้คืน",
		"เซิร์ฟเวอร์ Sync เป็นโอเพนซอร์ส ติดตั้งเองได้ด้วย Docker",
	] as const),
	faqEyebrow: "คำถาม",
	faqHeading: "ก่อนเข้ารายชื่อรอ",
	faqQuestions: Object.freeze([
		"Sync ต่างจาก traj ยังไง",
		"คุณอ่านข้อมูลของฉันได้ไหม",
		"ถ้าลืมรหัสผ่านทำยังไง",
		"เปิดใช้เมื่อไหร่",
		"มีทดลองใช้ฟรีไหม",
		"ราคารวม VAT หรือยัง",
		"รันเซิร์ฟเวอร์เองได้ไหม",
	] as const),
	faqAnswers: Object.freeze([
		"traj ใช้ฟรีบนคอมพิวเตอร์เครื่องเดียว Sync คือบริการเสริมแบบเสียเงินที่ทำให้หลายเครื่องตรงกัน",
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
