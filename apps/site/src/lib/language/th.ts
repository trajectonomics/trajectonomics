import { releaseFor } from "../site/release-snapshot"
import type { LanguageEntry } from "./language"
import { THAI_CONSENT } from "./th-consent"
import { THAI_SECTIONS } from "./th-sections"

/** The release strings Thai prints, from the committed Release snapshot. */
const RELEASE = releaseFor("th")

/** Thai: the Language of Thailand when no tag chooses; its home is a build path, not an address. */
export const THAI: LanguageEntry = Object.freeze({
	language: "th",
	buildPath: "th",
	locale: "th_TH",
	countries: Object.freeze(["TH"]),
	dictionary: Object.freeze({
		...THAI_SECTIONS,
		...THAI_CONSENT,
		documentTitle: "Trajectonomics — ซอฟต์แวร์จำลองการเงินสำหรับ AI agent",
		description:
			"Trajectonomics สร้าง traj ซอฟต์แวร์จำลองการเงินโอเพนซอร์สสำหรับยุค AI — CLI และสกิลที่ AI agent ของคุณใช้วางแผนเกษียณ ไม่ต้องสร้างบัญชี",
		languageName: "ไทย",
		languageSwitchLabel: "ไทย",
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
		shareCaption: "ซอฟต์แวร์จำลองการเงินโอเพนซอร์ส สำหรับยุค AI",
		heroHeadingPrefix: "ซอฟต์แวร์จำลองการเงิน",
		heroHeadingAccent: "สำหรับยุค AI",
		heroVersion: RELEASE.heroVersion,
		heroLicence: "AGPL-3.0 · โอเพนซอร์ส",
		releaseLine: RELEASE.releaseLine,
		releaseDate: RELEASE.releaseDate,
		heroSubline:
			"traj คือซอฟต์แวร์จำลองการเงินโอเพนซอร์สฟรีสำหรับ AI agent ใช้ได้ทั้งเป็นสกิลและ CLI — ทำงานบนเครื่องคุณ ไม่ต้องสร้างบัญชี ไม่มีแดชบอร์ด ไม่ต้องสมัครสมาชิก",
		factLabels: Object.freeze(["สกุลเงิน", "ครั้งแรก", "เอเจนต์"] as const),
		factTexts: Object.freeze([
			"ตอนนี้ใช้ได้เฉพาะเงินบาท",
			"ดาวน์โหลดประมาณ 100 MB ครั้งเดียว",
			"เอเจนต์เขียนโค้ดที่รันคำสั่งได้ เช่น Claude Code, Codex หรือ Cursor",
		] as const),
		docsLink: "เอกสาร",
		blogLink: "บล็อก",
		dataLink: "ข้อมูล",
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
