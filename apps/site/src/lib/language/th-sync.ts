import type { SyncDictionary, SyncLanguageEntry } from "./sync-dictionary"

/** The Thai words of the Sync page (#971). */
const THAI_SYNC_DICTIONARY: SyncDictionary = Object.freeze({
	documentTitle: "traj Sync — ข้อมูลเงินของคุณ ตรงกันทุกเครื่อง",
	description:
		"ซิงก์ที่เข้ารหัสตั้งแต่ต้นทางถึงปลายทางสำหรับ traj เร็วๆ นี้ ฿99 ต่อเดือน หรือ ฿990 ต่อปี ฟรี 2 เดือน เข้ารายชื่อรอฟรี",
	heroHeadingPrefix: "ข้อมูลเงินของคุณ",
	heroHeadingAccent: "ตรงกันทุกเครื่อง",
	comingSoon: "เร็วๆ นี้",
	pictureAlt: "คอมพิวเตอร์สองเครื่องเชื่อมกันด้วยเส้นทางที่เข้ารหัสผ่านแม่กุญแจ",
	pictureCaption: "เข้ารหัสก่อนออกจากเครื่อง",
	priceMonthlyUnit: "+ VAT / เดือน",
	priceYearlyLead: "หรือ ",
	priceYearlyUnit: " + VAT / ปี · ",
	priceYearlyFree: "ฟรี 2 เดือน",
	waitlistCta: "เข้ารายชื่อรอ (ฟรี)",
	waitlistNote: "เราอีเมลถึงคุณครั้งเดียวตอนเปิดใช้",
	pointTitles: Object.freeze([
		"เราอ่านข้อมูลของคุณไม่ได้",
		"ใช้ได้ทุกคอมพิวเตอร์ของคุณ",
		"เครื่องหาย ข้อมูลไม่หาย",
	] as const),
	selfHostLead: "traj ใช้ฟรีตลอด · อยากรันเอง?",
	selfHostLink: "ติดตั้งเองฟรีด้วย Docker",
	faqSummary: "คำถามที่พบบ่อย",
	faqAnswer: "ถ้าลืมรหัสผ่านและกุญแจกู้คืน เราช่วยกู้ข้อมูลไม่ได้ เพราะเราอ่านข้อมูลของคุณไม่ได้",
})

/** Thai's Sync page: the Language's own build path under `sync/`. */
export const THAI_SYNC: SyncLanguageEntry = Object.freeze({
	language: "th",
	buildPath: "th",
	dictionary: THAI_SYNC_DICTIONARY,
})
