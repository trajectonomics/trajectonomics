import { OPENJOT_SUPPORTED_APPS } from "../site/openjot"
import type { OpenJotDictionary, OpenJotLanguageEntry } from "./openjot-dictionary"
import { THAI_OPENJOT_CAPABILITIES } from "./th-openjot-capabilities"
import { THAI_OPENJOT_GALLERY } from "./th-openjot-gallery"
import { THAI_OPENJOT_HOW } from "./th-openjot-how"
import { THAI_OPENJOT_REVIEW } from "./th-openjot-review"
import { THAI_OPENJOT_TESTER_PROGRESS, THAI_OPENJOT_TESTERS } from "./th-openjot-testers"

/** The Thai words of the OpenJot page, ported from the app's own landing page (ADR 0032). */
const THAI_OPENJOT_DICTIONARY: OpenJotDictionary = Object.freeze({
	documentTitle: "OpenJot — แอปจดรายรับรายจ่ายจากสลิป ฟรีบน Android",
	description:
		"OpenJot แอปจดรายรับรายจ่ายฟรีบน Android อ่านสลิปในมือถือแล้วจดให้เอง แยกหมวดให้ ไม่ต้องสมัคร ไม่มีโฆษณา",
	heroHeadingPrefix: "โอนปุ๊บ",
	heroHeadingAccent: "OpenJot จดให้ปั๊บ",
	heroEyebrow: "แอป Android",
	heroLede: "อ่านสลิปในมือถือ แล้วจดรายจ่ายให้เอง",
	inAppTitle: "เปิดจากในแอป Instagram, LINE หรือ Facebook อยู่ใช่ไหม",
	inAppText:
		"แตะ ⋮ หรือ ⋯ มุมขวาบน แล้วเลือก “เปิดในเบราว์เซอร์” ก่อนสมัครทดสอบ เพราะล็อกอิน Google ได้เฉพาะในเบราว์เซอร์",
	demoStart: "ลองใช้แอป",
	demoHint: "แอปจริง ข้อมูลตัวอย่าง",
	demoOpen: "เปิดเต็มจอ",
	demoFrameTitle: "OpenJot ด้วยข้อมูลตัวอย่าง",
	phoneAlt: "หน้าแรก: รายจ่ายของวันเรียงตามเวลา แต่ละรายการมีหมวด",
	featureTitles: Object.freeze([
		"สลิปกลายเป็นรายการ",
		"แยกหมวดให้เอง",
		"อยู่ในมือถือเป็นค่าเริ่มต้น",
		"ฟรี ไม่มีโฆษณา",
	] as const),
	supportedAppsLabel: "ใช้ได้กับ",
	supportedApps: OPENJOT_SUPPORTED_APPS,
	privacyPolicyLink: "นโยบายความเป็นส่วนตัว",
	termsLink: "ข้อตกลงการใช้งาน",
	guidesLink: "คู่มือ OpenJot",
	...THAI_OPENJOT_TESTERS,
	...THAI_OPENJOT_TESTER_PROGRESS,
	...THAI_OPENJOT_HOW,
	...THAI_OPENJOT_GALLERY,
	...THAI_OPENJOT_CAPABILITIES,
	...THAI_OPENJOT_REVIEW,
})

/** Thai's OpenJot page: the Language's own build path under `openjot/`. */
export const THAI_OPENJOT: OpenJotLanguageEntry = Object.freeze({
	language: "th",
	buildPath: "th",
	dictionary: THAI_OPENJOT_DICTIONARY,
})
