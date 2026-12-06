import { OPENJOT_SUPPORTED_APPS } from "../site/openjot"
import type { OpenJotDictionary, OpenJotLanguageEntry } from "./openjot-dictionary"
import { THAI_OPENJOT_FAQ } from "./th-openjot-faq"
import { THAI_OPENJOT_PRIVACY } from "./th-openjot-privacy"
import { THAI_OPENJOT_TESTER_PROGRESS, THAI_OPENJOT_TESTERS } from "./th-openjot-testers"

/** The Thai words of the OpenJot page, ported from the app's own landing page (ADR 0032). */
const THAI_OPENJOT_DICTIONARY: OpenJotDictionary = Object.freeze({
	documentTitle: "OpenJot — แอปจดรายรับรายจ่ายจากสลิป ฟรีบน Android",
	description:
		"OpenJot แอปจดรายรับรายจ่ายฟรีบน Android อ่านสลิปในมือถือแล้วจดให้เอง แยกหมวดให้ ไม่ต้องสมัคร ไม่มีโฆษณา",
	heroHeadingPrefix: "โอนปุ๊บ",
	heroHeadingAccent: "OpenJot จดให้ปั๊บ",
	heroLede: "แอป Android ที่อ่านสลิปในมือถือ แล้วจดรายจ่ายให้เอง ฟรี ไม่ต้องสมัคร ไม่มีโฆษณา",
	downloadCta: "ดาวน์โหลดแอป",
	inAppTitle: "เปิดจากในแอป Instagram, LINE หรือ Facebook อยู่ใช่ไหม",
	inAppText: "แตะ ⋮ หรือ ⋯ มุมขวาบน แล้วเลือก “เปิดในเบราว์เซอร์” ก่อนดาวน์โหลด จะดาวน์โหลดได้ชัวร์กว่า",
	demoStart: "ลองใช้แอป",
	demoHint: "แอปจริง ใช้ข้อมูลตัวอย่าง ลองเพิ่มรายการหรือสแกนสลิปได้เลย",
	demoOpen: "เปิดเต็มจอ",
	demoFrameTitle: "OpenJot ด้วยข้อมูลตัวอย่าง",
	phoneAlt: "หน้าแรก: รายจ่ายของวันเรียงตามเวลา แต่ละรายการมีหมวด",
	featuresEyebrow: "ฟีเจอร์",
	featuresHeading: "OpenJot ทำอะไรได้บ้าง",
	featureTitles: Object.freeze([
		"อ่านสลิปจาก 20 แอป",
		"แยกหมวดให้เอง",
		"รู้ว่าโอนเข้าบัญชีตัวเอง",
		"ตั้งงบ",
		"นำเข้าใบแจ้งยอดบัตรเครดิต",
		"ส่งออก CSV/JSON",
	] as const),
	featureCopies: Object.freeze([
		"อ่าน QR และตัวหนังสือบนสลิปได้ในเครื่อง ไม่ต้องพิมพ์เอง",
		"มีกฎแยกหมวดร้านค้าในตัว 247 ข้อ ตั้งแต่ 7-Eleven ถึง BTS แก้หมวดครั้งเดียว ครั้งหน้า OpenJot จำได้เอง",
		"โอนเงินระหว่างบัญชีของตัวเองไม่ใช่รายจ่าย OpenJot ดูออก และไม่นับซ้ำ",
		"ตั้งงบแล้วรู้ว่ายังใช้ได้อีกวันละเท่าไหร่ ดูกราฟแยกตามหมวด และเทียบย้อนหลัง 6 เดือน",
		"นำเข้าใบแจ้งยอด PDF ที่ตั้งรหัสไว้ได้เลย ทั้ง KBank, SCB, KTC, Krungsri, BBL, ttb, UOB และ AEON",
		"ส่งออกเป็น CSV หรือ JSON ได้ทุกเมื่อ แอปมีภาษาไทยและอังกฤษ ธีมชมพูหรือดำส้ม",
	] as const),
	supportedAppsLabel: "ใช้ได้กับ",
	supportedApps: OPENJOT_SUPPORTED_APPS,
	...THAI_OPENJOT_PRIVACY,
	...THAI_OPENJOT_TESTERS,
	...THAI_OPENJOT_TESTER_PROGRESS,
	...THAI_OPENJOT_FAQ,
	closingHeading: "ให้ OpenJot ช่วยจดตั้งแต่วันนี้",
	closingLede: "ฟรี โอเพนซอร์ส และทุกรายการอยู่ในมือถือคุณ",
})

/** Thai's OpenJot page: the Language's own build path under `openjot/`. */
export const THAI_OPENJOT: OpenJotLanguageEntry = Object.freeze({
	language: "th",
	buildPath: "th",
	dictionary: THAI_OPENJOT_DICTIONARY,
})
