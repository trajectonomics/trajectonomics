import type { HubCopy } from "./hub-copy"
import type { HubProduct } from "./hubs"

/** OpenJot's hub in Thai. The copy is final: change it only with its owner. */
const OPENJOT = Object.freeze({
	linkLabel: "คู่มือ OpenJot",
	title: "คู่มือ OpenJot แอปจดรายรับรายจ่ายฟรี อ่านสลิปให้เอง · Trajectonomics",
	description:
		"รวมคู่มือ OpenJot แอป Android ฟรีที่อ่านสลิปธนาคารไทยแล้วจดรายรับรายจ่ายให้เอง ตั้งแต่ติดตั้ง ตั้งงบ นำเข้าใบแจ้งยอดบัตรเครดิต ไปจนถึงเทียบกับแอปอื่น",
	heading: "คู่มือ OpenJot แอปจดรายรับรายจ่ายที่อ่านสลิปให้เอง",
	intro:
		"OpenJot คือแอป Android ฟรีและโอเพนซอร์ส อ่านสลิปที่แอปธนาคารไทยเซฟไว้ในมือถือแล้วจดรายจ่ายพร้อมแยกหมวดให้เอง ไม่ต้องสมัคร ไม่มีโฆษณา และข้อมูลอยู่แค่ในเครื่องของคุณ หน้านี้รวมคู่มือ OpenJot ทุกเรื่องไว้ที่เดียว",
	install: "ติดตั้ง OpenJot",
	questionsHeading: "คำถามที่พบบ่อย",
	questions: Object.freeze([
		{
			question: "MooJot เปลี่ยนชื่อเป็นอะไร",
			answer: ["MooJot เปลี่ยนชื่อเป็น OpenJot แล้ว เป็นแอปเดิมจาก Trajectonomics"],
		},
		{
			question: "ติดตั้งแอปยังไง",
			answer: [
				"ไปที่",
				{ text: "หน้า OpenJot", target: "install" },
				" กดสมัครทดสอบ เข้ากลุ่มผู้ทดสอบ แล้วกด “เป็นผู้ทดสอบ” ใน Google Play จากนั้นก็ติดตั้ง OpenJot ได้เลย ถ้าไม่อยากรอ จะติดตั้งจากไฟล์ APK ตาม",
				{ text: "คู่มือติดตั้ง OpenJot", target: "guide" },
				" ก็ได้",
			],
		},
		{
			question: "ใช้กับ iPhone ได้ไหม",
			answer: ["ยังไม่ได้ ตอนนี้มีแค่ Android"],
		},
		{
			question: "ต้องต่ออินเทอร์เน็ตไหม",
			answer: [
				"ไม่ต้อง การอ่านสลิปและการแยกหมวดทำในเครื่องทั้งหมด ถ้าต่อเน็ตอยู่ ML Kit ของ Google (ตัวช่วยอ่านภาษาอังกฤษบนสลิป) จะส่งสถิติการใช้งาน เช่น รุ่นมือถือและเวอร์ชันแอป ให้ Google โดยไม่ส่งรูปหรือข้อความบนสลิป และถ้าคุณเปิดส่งสถิติแบบไม่ระบุตัวตน (ไม่มีรายการหรือยอดเงิน) แอปจะส่งตอนต่อเน็ตเช่นกัน",
			],
		},
		{
			question: "เสียเงินไหม",
			answer: ["ไม่เสียเลย ไม่มีโฆษณา ไม่มีค่ารายเดือน และเป็นโอเพนซอร์สภายใต้สัญญาอนุญาต AGPL-3.0"],
		},
	]),
	comparisonLabel: "อ่านบทความเทียบ OpenJot กับเหมียวจด",
} satisfies HubCopy)

/** Every hub's Thai copy, by Product: a Product with a hub has its copy here too. */
export const HUB_COPY_TH: Readonly<Record<HubProduct, HubCopy>> = Object.freeze({
	openjot: OPENJOT,
})
