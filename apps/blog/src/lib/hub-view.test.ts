import { describe, expect, test } from "bun:test"
import { answerText, hubView } from "./hub-view"
import { HUB_PRODUCTS, hubPath } from "./hubs"
import { LANGUAGES } from "./languages"

describe("the English hub's view", () => {
	const view = hubView("openjot", "en")

	test("resolves its trail, its install section and its guide and comparison links", () => {
		expect(view.path).toBe("/blog/openjot/")
		expect(view.front).toBe("/blog/")
		expect(view.name).toBe("OpenJot")
		expect(view.install).toEqual({ label: "Install OpenJot", href: "/openjot/#install" })
		expect(view.comparison).toEqual({
			label: "Read the OpenJot vs MeowJot comparison",
			href: "/blog/compare/openjot-vs-meowjot/",
		})
		expect(view.linkLabel).toBe("OpenJot guides")
	})

	test("says the copy verbatim, title, description, heading and intro", () => {
		expect(view.title).toBe("OpenJot guides: free Thai expense tracker · Trajectonomics")
		expect(view.description).toBe(
			"Guides for OpenJot, the free Android app that logs your spending from Thai bank slips: install it, budget from payday, import card statements, compare apps.",
		)
		expect(view.heading).toBe("OpenJot guides")
		expect(view.intro).toBe(
			"OpenJot is a free, open-source Android app that reads the payment slips your Thai banking apps save and logs each expense, sorted by category. No sign-up, no ads, and your records stay on your phone. Every OpenJot guide is on this page.",
		)
	})

	test("says the five questions and answers verbatim, and links the install answer", () => {
		expect(view.questionsHeading).toBe("Questions")
		expect(view.questions.map((entry) => entry.question)).toEqual([
			"What happened to MooJot?",
			"How do I install the app?",
			"Does it work on iPhone?",
			"Does it need the internet?",
			"Does it cost anything?",
		])
		expect(view.questions.map((entry) => answerText(entry.answer))).toEqual([
			"MooJot is now OpenJot, the same app by Trajectonomics.",
			"Open the OpenJot page, sign up as a tester and join the tester group, then tap “Become a tester” on Google Play and install OpenJot. If you'd rather not wait, install the APK with the OpenJot install guide.",
			"Not yet. OpenJot is Android-only for now.",
			"No. Slip reading, OCR and categories all run on the phone. When you're online, Google's ML Kit, which reads the English text on slips, sends Google usage stats such as your phone model and the app version, never the photo or its text. If you choose to share anonymous usage stats (never your records or amounts), the app also sends them when you're online.",
			"No. There are no ads and no subscription, and it's open source under the AGPL-3.0 license.",
		])
		expect(view.questions[1]?.answer).toEqual([
			"Open the ",
			{ text: "OpenJot page", href: "/openjot/#install" },
			", sign up as a tester and join the tester group, then tap “Become a tester” on Google Play and install OpenJot. If you'd rather not wait, install the APK with ",
			{ text: "the OpenJot install guide", href: "/blog/guides/install-openjot-on-android/" },
			".",
		])
	})
})

describe("the Thai hub's view", () => {
	const view = hubView("openjot", "th")

	test("resolves its addresses in the Thai tree", () => {
		expect(view.path).toBe("/th/blog/openjot/")
		expect(view.front).toBe("/th/blog/")
		expect(view.install).toEqual({ label: "ติดตั้ง OpenJot", href: "/th/openjot/#install" })
		expect(view.comparison).toEqual({
			label: "อ่านบทความเทียบ OpenJot กับเหมียวจด",
			href: "/th/blog/compare/openjot-vs-meowjot/",
		})
		expect(view.linkLabel).toBe("คู่มือ OpenJot")
	})

	test("says the copy verbatim, title, description, heading and intro", () => {
		expect(view.title).toBe("คู่มือ OpenJot แอปจดรายรับรายจ่ายฟรี อ่านสลิปให้เอง · Trajectonomics")
		expect(view.description).toBe(
			"รวมคู่มือ OpenJot แอป Android ฟรีที่อ่านสลิปธนาคารไทยแล้วจดรายรับรายจ่ายให้เอง ตั้งแต่ติดตั้ง ตั้งงบ นำเข้าใบแจ้งยอดบัตรเครดิต ไปจนถึงเทียบกับแอปอื่น",
		)
		expect(view.heading).toBe("คู่มือ OpenJot แอปจดรายรับรายจ่ายที่อ่านสลิปให้เอง")
		expect(view.intro).toBe(
			"OpenJot คือแอป Android ฟรีและโอเพนซอร์ส อ่านสลิปที่แอปธนาคารไทยเซฟไว้ในมือถือแล้วจดรายจ่ายพร้อมแยกหมวดให้เอง ไม่ต้องสมัคร ไม่มีโฆษณา และข้อมูลอยู่แค่ในเครื่องของคุณ หน้านี้รวมคู่มือ OpenJot ทุกเรื่องไว้ที่เดียว",
		)
	})

	test("says the five questions and answers verbatim, and links the install answer in Thai", () => {
		expect(view.questionsHeading).toBe("คำถามที่พบบ่อย")
		expect(view.questions.map((entry) => entry.question)).toEqual([
			"MooJot เปลี่ยนชื่อเป็นอะไร",
			"ติดตั้งแอปยังไง",
			"ใช้กับ iPhone ได้ไหม",
			"ต้องต่ออินเทอร์เน็ตไหม",
			"เสียเงินไหม",
		])
		expect(view.questions.map((entry) => answerText(entry.answer))).toEqual([
			"MooJot เปลี่ยนชื่อเป็น OpenJot แล้ว เป็นแอปเดิมจาก Trajectonomics",
			"ไปที่หน้า OpenJot กดสมัครทดสอบ เข้ากลุ่มผู้ทดสอบ แล้วกด “เป็นผู้ทดสอบ” ใน Google Play จากนั้นก็ติดตั้ง OpenJot ได้เลย ถ้าไม่อยากรอ จะติดตั้งจากไฟล์ APK ตามคู่มือติดตั้ง OpenJot ก็ได้",
			"ยังไม่ได้ ตอนนี้มีแค่ Android",
			"ไม่ต้อง การอ่านสลิปและการแยกหมวดทำในเครื่องทั้งหมด ถ้าต่อเน็ตอยู่ ML Kit ของ Google (ตัวช่วยอ่านภาษาอังกฤษบนสลิป) จะส่งสถิติการใช้งาน เช่น รุ่นมือถือและเวอร์ชันแอป ให้ Google โดยไม่ส่งรูปหรือข้อความบนสลิป และถ้าคุณเปิดส่งสถิติแบบไม่ระบุตัวตน (ไม่มีรายการหรือยอดเงิน) แอปจะส่งตอนต่อเน็ตเช่นกัน",
			"ไม่เสียเลย ไม่มีโฆษณา ไม่มีค่ารายเดือน และเป็นโอเพนซอร์สภายใต้สัญญาอนุญาต AGPL-3.0",
		])
		expect(view.questions[1]?.answer).toEqual([
			"ไปที่",
			{ text: "หน้า OpenJot", href: "/th/openjot/#install" },
			" กดสมัครทดสอบ เข้ากลุ่มผู้ทดสอบ แล้วกด “เป็นผู้ทดสอบ” ใน Google Play จากนั้นก็ติดตั้ง OpenJot ได้เลย ถ้าไม่อยากรอ จะติดตั้งจากไฟล์ APK ตาม",
			{ text: "คู่มือติดตั้ง OpenJot", href: "/th/blog/guides/install-openjot-on-android/" },
			" ก็ได้",
		])
	})
})

describe("every hub's view", () => {
	test("is built for every Language the blog knows, with five questions and its own address", () => {
		for (const product of HUB_PRODUCTS) {
			for (const language of LANGUAGES) {
				const view = hubView(product, language)
				expect(view.questions).toHaveLength(5)
				expect(view.path).toBe(hubPath(product, language))
			}
		}
	})

	test("answers in plain text with each link's words and no address", () => {
		expect(answerText(["a ", { text: "b", href: "/c/" }, " d"])).toBe("a b d")
	})
})
