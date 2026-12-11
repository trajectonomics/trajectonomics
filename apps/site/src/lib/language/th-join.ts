import type { JoinDictionary, JoinLanguageEntry } from "./join-dictionary"

/** The Thai words of the Join page (#1518). */
const THAI_JOIN_DICTIONARY: JoinDictionary = Object.freeze({
	documentTitle: "เข้าร่วมพื้นที่ด้วยลิงก์คำเชิญ — Trajectonomics",
	heading: "เข้าร่วมด้วยลิงก์",
	openJotLead: "ใน OpenJot ให้วางลิงก์คำเชิญทั้งลิงก์ในช่องเข้าร่วมด้วยลิงก์ แล้วส่งคำขอเข้าร่วมของคุณ",
	cliLead: "บนคอมพิวเตอร์ ให้รันคำสั่งนี้กับ OpenRetire แล้ววางลิงก์ทั้งลิงก์ในบรรทัดเดียว:",
	cliCommand: "openretire sync join-space --my-name YourName",
	cliNote: "คำสั่งอ่านบรรทัดนั้นเป็นลิงก์คำเชิญ และ YourName คือชื่อที่ผู้เชิญเห็น",
	privacy:
		"หน้านี้ไม่เห็นลิงก์ของคุณเลย ส่วนที่อยู่หลัง # อยู่ในเบราว์เซอร์ของคุณเท่านั้น: ไม่มีอะไรในหน้านี้อ่าน คัดลอก หรือส่งมันไปที่ใดเลย",
})

/** Thai's Join page: the Language's own build path under `join/`. */
export const THAI_JOIN: JoinLanguageEntry = Object.freeze({
	language: "th",
	buildPath: "th",
	dictionary: THAI_JOIN_DICTIONARY,
})
