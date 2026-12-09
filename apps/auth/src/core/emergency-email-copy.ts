/**
 * The words of the two transactional emergency emails, in English and Thai (ADR 0012, decision 7).
 * Each function returns plain text. The renderer escapes it for HTML, so nothing here is markup.
 */

export type EmailLanguage = "en" | "th"

export type RequestParts = {
	readonly who: string
	readonly waitDays: number
	readonly releaseAt: string
}

export type KitParts = {
	readonly kitName: string
	readonly who: string
	readonly usedAt: string
}

export type EmailCopy = {
	/** Names the account the words are about: its display name when there is one, and its id always. */
	readonly identify: (id: string, name: string | undefined) => string
	readonly requestSubject: string
	readonly requestBody: (parts: RequestParts) => readonly string[]
	readonly kitSubject: string
	readonly kitBody: (parts: KitParts) => readonly string[]
}

const EN: EmailCopy = {
	identify: (id, name) =>
		name === undefined ? `account ID: ${id}` : `${name} (account ID: ${id})`,
	requestSubject: "Someone asked for emergency access to your data",
	requestBody: ({ who, waitDays, releaseAt }) => [
		`Someone asked for emergency access to your synced data.\nRequested by: ${who}`,
		`Waiting period: ${waitDays} days.\nAccess is released automatically at ${releaseAt} unless you answer first.`,
		"To deny or allow this request now, open OpenJot or openretire and choose Deny or Allow for it.",
	],
	kitSubject: "An emergency kit was used on your account",
	kitBody: ({ kitName, who, usedAt }) => [
		`Emergency kit '${kitName}' was used by ${who}.\nUsed at: ${usedAt}`,
		"Your next unlock will ask you to rotate your sync keys. Rotating cancels every emergency kit.",
		"You can also remove this person from your trusted contacts in OpenJot or openretire.",
	],
}

const TH: EmailCopy = {
	identify: (id, name) => (name === undefined ? `รหัสบัญชี: ${id}` : `${name} (รหัสบัญชี: ${id})`),
	requestSubject: "มีคนขอสิทธิ์เข้าถึงข้อมูลฉุกเฉินของคุณ",
	requestBody: ({ who, waitDays, releaseAt }) => [
		`มีคนขอสิทธิ์เข้าถึงข้อมูลที่ซิงก์ของคุณในกรณีฉุกเฉิน\nผู้ขอ: ${who}`,
		`ระยะเวลารอ: ${waitDays} วัน\nจะเปิดให้เข้าถึงโดยอัตโนมัติเมื่อ ${releaseAt} หากคุณยังไม่ตอบ`,
		"หากต้องการปฏิเสธหรืออนุญาตคำขอนี้ทันที เปิด OpenJot หรือ openretire แล้วเลือกปฏิเสธหรืออนุญาต",
	],
	kitSubject: "มีการใช้ชุดฉุกเฉินในบัญชีของคุณ",
	kitBody: ({ kitName, who, usedAt }) => [
		`ชุดฉุกเฉิน '${kitName}' ถูกใช้โดย ${who}\nใช้เมื่อ: ${usedAt}`,
		"การปลดล็อกครั้งถัดไปจะขอให้คุณหมุนเวียนกุญแจซิงก์ การหมุนเวียนจะยกเลิกชุดฉุกเฉินทั้งหมด",
		"คุณลบผู้ถือนี้ออกจากผู้ติดต่อที่ไว้วางใจได้ใน OpenJot หรือ openretire",
	],
}

/** The copy for one language. */
export const COPY: Readonly<Record<EmailLanguage, EmailCopy>> = Object.freeze({ en: EN, th: TH })
