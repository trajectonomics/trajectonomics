import { releaseFor } from "../site/release-snapshot"
import type { LanguageEntry } from "./language"
import { THAI_CONSENT } from "./th-consent"
import { THAI_SECTIONS } from "./th-sections"

/** The release strings Thai prints, from the committed Release snapshot. */
const RELEASE = releaseFor("th")

/** Thai: the Default Language; its home is a build path, not an address. */
export const THAI: LanguageEntry = Object.freeze({
	language: "th",
	buildPath: "th",
	locale: "th_TH",
	dictionary: Object.freeze({
		...THAI_SECTIONS,
		...THAI_CONSENT,
		documentTitle: "OpenRetire — ซอฟต์แวร์จำลองการเงินสำหรับเดสก์ท็อป",
		description:
			"OpenRetire เป็นแอปเดสก์ท็อปจำลองการเงินโอเพนซอร์สฟรี (ลิงก์ดาวน์โหลดเร็วๆ นี้) และใช้ได้ผ่าน traj CLI กับสกิลเอเจนต์ AI",
		languageName: "ไทย",
		languageSwitchLabel: "ไทย",
		languageMenuLabel: "ภาษา",
		menuLabel: "เมนู",
		shareMonths: Object.freeze([
			"ม.ค.",
			"ก.พ.",
			"มี.ค.",
			"เม.ย.",
			"พ.ค.",
			"มิ.ย.",
			"ก.ค.",
			"ส.ค.",
			"ก.ย.",
			"ต.ค.",
			"พ.ย.",
			"ธ.ค.",
		] as const),
		shareFreeLabel: "หยุดทำงานได้",
		shareChartAlt: "เส้นมูลค่าสุทธิสีเทาตอนยังทำงาน เปลี่ยนเป็นสีส้มที่ {date}: {free}",
		shareCaption: "ซอฟต์แวร์จำลองการเงินโอเพนซอร์ส สำหรับเดสก์ท็อป",
		heroHeadingPrefix: "ซอฟต์แวร์จำลองการเงิน",
		heroHeadingAccent: "สำหรับเดสก์ท็อป",
		heroVersion: RELEASE.heroVersion,
		heroLicence: "AGPL-3.0 · โอเพนซอร์ส",
		releaseLine: RELEASE.releaseLine,
		releaseDate: RELEASE.releaseDate,
		heroSubline:
			"จำลองการเงินโอเพนซอร์สฟรีบนเดสก์ท็อปของคุณ — ข้อมูลอยู่บนเครื่อง ไม่ต้องสร้างบัญชี ไม่ต้องสมัครสมาชิก และยังใช้ได้ผ่าน traj CLI กับสกิล AI",
		heroDownloadSoon: "ลิงก์ดาวน์โหลดเร็วๆ นี้",
		heroSecondaryLink: "ใช้ traj CLI และสกิล",
		factLabels: Object.freeze(["แอปเดสก์ท็อป", "สกุลเงิน", "CLI และเอเจนต์"] as const),
		factTexts: Object.freeze([
			"ลิงก์ดาวน์โหลดเร็วๆ นี้ ทำงานบนเครื่องคุณ",
			"ตอนนี้ใช้ได้เฉพาะเงินบาท",
			"ใช้ได้วันนี้: traj CLI (ครั้งแรกประมาณ 100 MB) และสกิลสำหรับ Claude Code, Codex หรือ Grok Build",
		] as const),
		docsLink: "เอกสาร",
		blogLink: "บล็อก",
		dataLink: "ข้อมูล",
		openretireLink: "OpenRetire",
		openjotLink: "OpenJot",
		repoLinkLabel: "ดาวบน GitHub",
		cliInstallLink: "ติดตั้ง CLI โดยตรง",
		copy: "คัดลอกพรอมต์ให้เอเจนต์ของคุณ",
		copied: "คัดลอกพรอมต์แล้ว",
		copiedLabel: "คัดลอกแล้ว",
		copyFailed: "เลือกพรอมต์แล้วคัดลอก",
		licence: "AGPL-3.0-only",
		org: "trajectonomics",
		footerDisclaimer:
			"ยังอาจมีบั๊ก ระบบจะคำนวณภาษีเมื่อคุณขอเท่านั้น และทุกตัวเลขบอกว่ารวมภาษีหรือไม่ เชื่อตัวเลขที่ traj ส่งกลับ หากพบบั๊ก ให้เปิด issue ที่ https://github.com/trajectonomics/trajectonomics/tree/main/apps/cli แล้วเราจะอัปเดตโดยเร็ว",
		notFoundHeading: "ไม่พบหน้านี้",
		notFoundBody: "ลิงก์นี้อาจถูกย้ายหรือพิมพ์ผิด",
	}),
	ownerWritten: Object.freeze([] as const),
})
