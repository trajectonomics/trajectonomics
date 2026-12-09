import type { PlatformDictionary, PlatformLanguageEntry } from "./platform-dictionary"

/** The Thai words of the Platform page (#1193). */
const THAI_PLATFORM_DICTIONARY: PlatformDictionary = Object.freeze({
	documentTitle: "แอปส่งอะไรถึงเราบ้าง — Trajectonomics",
	description:
		"ไม่มีแอปไหนส่งรายการเงินของคุณถึงเรา นี่คือสิ่งที่ OpenRetire, OpenJot และเว็บไซต์นี้ส่ง เหตุผล และวิธีรันเซิร์ฟเวอร์เอง",
	eyebrow: "แพลตฟอร์ม",
	heroHeadingPrefix: "ข้อมูลเงินของคุณ",
	heroHeadingAccent: "อยู่บนเครื่องของคุณ",
	heroSubline: "ไม่มีแอปไหนส่งรายการเงินของคุณถึงเรา ด้านล่างคือสิ่งที่ส่ง และส่งเมื่อไร",
	appsLabel: "แต่ละแอปส่งอะไรถึงเรา",
	recordsLabel: "รายการเงินของคุณ",
	usageLabel: "สถิติการใช้งาน",
	accountLabel: "บัญชี",
	openRetireName: "OpenRetire",
	openRetireKind: "คอมมานด์ไลน์ แดชบอร์ด และแอปเดสก์ท็อป",
	openJotName: "OpenJot",
	openJotKind: "แอป Android",
	websiteName: "เว็บไซต์นี้",
	websiteKind: "trajectonomics.com",
	never: "ไม่ส่งเลย",
	none: "ไม่มี",
	openRetireUsage: "เปิดอยู่ ปิดได้ด้วย",
	openJotUsage: "ปิดไว้จนกว่าคุณจะเปิด",
	openJotAccount: "เฉพาะเมื่อคุณลงชื่อเข้าใช้",
	websiteUsage: "นับการเข้าชมโดยไม่ใช้คุกกี้ มีรหัสผู้เข้าชมเฉพาะเมื่อคุณกดอนุญาต",
	websiteFormNote: "แบบฟอร์มสมัครทดสอบ OpenJot บนเว็บไซต์นี้เก็บอีเมลที่คุณพิมพ์ไว้ เพื่อเชิญคุณเข้าร่วมทดสอบ",
	detailsLead: "รายละเอียดทั้งหมด:",
	openJotPolicyLink: "นโยบายความเป็นส่วนตัวของ OpenJot",
	openRetireTelemetryLink: "การนับการใช้งานของ OpenRetire",
	whyEyebrow: "ทำไม",
	whyHeading: "แต่ละอย่างมีไว้ทำอะไร",
	whyTitles: Object.freeze(["สถิติการใช้งาน", "บัญชี"] as const),
	whyCopies: Object.freeze([
		"บอกเราว่าแต่ละสัปดาห์มีคนใช้แต่ละแอปกี่คน และฟีเจอร์ไหนมีประโยชน์ ไม่มีจำนวนเงิน ชื่อ หรือสิ่งที่คุณพิมพ์",
		"ใช้ลงชื่อเข้าใช้ และทุกแอปทำงานเหมือนเดิมแม้ไม่มีบัญชี เร็วๆ นี้จะมีหน้า ข้อมูลของคุณ ให้ดูและลบสิ่งที่เราเก็บไว้",
	] as const),
	platformEyebrow: "แพลตฟอร์ม",
	platformHeading: "บัญชีเดียว ใช้ฟรี เราดูแลให้",
	platformLede: "บัญชีใช้ฟรีตลอดไป มีแค่ซิงก์บนเซิร์ฟเวอร์ของเราที่เสียเงิน",
	platformParts: Object.freeze([
		"บัญชี",
		"ข้อมูลของคุณ: ดูและลบสิ่งที่เราเก็บ",
		"ความเห็นและการบริจาค",
		"สถิติการใช้งานที่คุณอนุญาต",
	] as const),
	comingSoon: "เร็วๆ นี้",
	accountCta: "ไปที่บัญชีของคุณ",
	privacyPolicyLink: "นโยบายความเป็นส่วนตัว",
	controllerLead: "ผู้ก่อตั้งดูแลข้อมูลนี้ในนามบุคคล จนกว่าจะมีบริษัท Trajectonomics สอบถามได้ที่",
	selfHostEyebrow: "โฮสต์เอง",
	selfHostHeading: "รันเซิร์ฟเวอร์เอง",
	selfHostLede:
		"แอปใช้งานได้โดยไม่ต้องมีบัญชีและไม่ต้องต่อเน็ต เซิร์ฟเวอร์ที่แอปใช้ได้เป็นโอเพนซอร์ส ได้แก่ รีเลย์สำหรับซิงก์ เซิร์ฟเวอร์ MCP และบอท LINE ในอนาคต",
	modePlatform: "เซิร์ฟเวอร์ของคุณ ใช้บัญชีฟรีของเรา คนที่คุณอนุญาตลงชื่อเข้าใช้ด้วยบัญชี Trajectonomics",
	modeNone:
		"ไม่มีบัญชี ปกติรับการเชื่อมต่อเฉพาะจากเครื่องของคุณหรือเครือข่ายภายใน ถ้าจะเปิดให้เข้าจากอินเทอร์เน็ต ต้องตั้งโทเค็นของเซิร์ฟเวอร์",
	selfHostOptIn:
		"สถิติการใช้งานที่คุณอนุญาตยังส่งมาที่เรา แม้ใช้เซิร์ฟเวอร์ของคุณเอง เพราะที่อยู่เซิร์ฟเวอร์กับแพลตฟอร์มเป็นคนละตัวเลือกกัน",
	selfHostNoPlatform: "กำลังวางแผน: บิลด์ที่ไม่มีแพลตฟอร์มเลย สำหรับ F-Droid",
	selfHostStatus: "ยังไม่เปิดให้ใช้ เซิร์ฟเวอร์แต่ละตัวจะมีคู่มือเมื่อเปิดตัว",
	selfHostMcp:
		"เซิร์ฟเวอร์ MCP ของ OpenJot ไม่ส่งอะไรถึงเรา เมื่อคุณเชิญมันเข้าพื้นที่ มันอ่านพื้นที่นั้นได้ ถ้าเราโฮสต์ให้ ระเบียนที่มันใช้ตอบจะอยู่บนเซิร์ฟเวอร์ของเรา จนกว่าคุณจะถอดมันออกใน OpenJot ถ้าคุณโฮสต์เอง ระเบียนจะอยู่บนเซิร์ฟเวอร์ของคุณ การถอดออกจะหยุดการเข้าถึงข้อมูลใหม่ทั้งหมด",
	selfHostLink: "ติดตามเซิร์ฟเวอร์ซิงก์",
})

/** Thai's Platform page: the Language's own build path under `platform/`. */
export const THAI_PLATFORM: PlatformLanguageEntry = Object.freeze({
	language: "th",
	buildPath: "th",
	dictionary: THAI_PLATFORM_DICTIONARY,
})
