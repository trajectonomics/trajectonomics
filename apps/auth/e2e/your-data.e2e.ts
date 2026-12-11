import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { answerConsent, signUp } from "./people"

/** The section headings the console puts on the page, in ADR 0008's order with ADR 0013's MCP and Activity after Sync. */
const ENGLISH_HEADINGS = [
	"Sign-in methods",
	"Passkeys",
	"Connected apps",
	"Email updates",
	"Consent history",
	"AI-usage contributions",
	"Sync",
	"MCP",
	"Activity",
	"Download everything",
	"Delete account",
] as const

const THAI_HEADINGS = [
	"วิธีเข้าสู่ระบบ",
	"พาสคีย์",
	"แอปที่เชื่อมต่อ",
	"ข่าวสารทางอีเมล",
	"ประวัติความยินยอม",
	"ข้อมูลการใช้ AI ที่คุณแบ่งปัน",
	"ซิงค์",
	"MCP",
	"กิจกรรม",
	"ดาวน์โหลดข้อมูลทั้งหมด",
	"ลบบัญชี",
] as const

test("the account page is Your data v1, in the decided order", async ({ page }) => {
	await signUp(page)
	await answerConsent(page)
	await page.goto("/account/")
	await expect(page.locator("h1")).toHaveText("E2E Person")
	await expect(page.locator(".console-main h2")).toHaveText([...ENGLISH_HEADINGS])
})

test("the Thai account page has the same sections, in the same order", async ({ page }) => {
	await signUp(page)
	await answerConsent(page, false, "th")
	await page.goto("/th/account/")
	await expect(page.locator("h1")).toHaveText("E2E Person")
	await expect(page.locator(".console-main h2")).toHaveText([...THAI_HEADINGS])
})

test("consent history shows the first answer and gains a row when the switch saves", async ({
	page,
}) => {
	await signUp(page)
	await answerConsent(page, false)
	await page.goto("/account/")
	const rows = page.locator(".consent-row")
	await expect(rows).toHaveCount(1)
	await expect(rows.first()).toContainText("No to email updates")
	await expect(rows.first()).toContainText("At first sign-in")

	await page.getByRole("switch", { name: "Email updates" }).click()
	await expect(page.getByRole("switch", { name: "Email updates" })).toBeChecked()
	// The newest answer is first, and it says where it was given.
	await expect(rows).toHaveCount(2)
	await expect(rows.first()).toContainText("Yes to email updates")
	await expect(rows.first()).toContainText("On this page")
})

test("Sync has its address and panel, and AI usage links to the data site", async ({ page }) => {
	await signUp(page)
	await answerConsent(page)
	await page.goto("/account/")
	const sync = page.locator("#sync")
	// The local Worker has no sync relay bound, so the panel says sync cannot be reached yet.
	await expect(sync).toContainText("Sync can't be reached right now.")
	await expect(sync).toContainText("this server sees only account IDs and roles.")
	await expect(page.getByRole("link", { name: "See yours on the data site" })).toHaveAttribute(
		"href",
		"https://trajectonomics.com/data/me",
	)
})

test("Download JSON saves the export without the session token", async ({ page }) => {
	await signUp(page)
	await answerConsent(page)
	await page.goto("/account/")

	const [download] = await Promise.all([
		page.waitForEvent("download"),
		page.getByRole("button", { name: "Download JSON" }).click(),
	])
	expect(download.suggestedFilename()).toMatch(/^trajectonomics-account-\d{4}-\d{2}-\d{2}\.json$/)

	const file = await download.path()
	if (file === null) throw new Error("the browser saved no file for the download")
	const text = await readFile(file, "utf8")
	const exported = JSON.parse(text) as { format?: unknown; version?: unknown }
	expect(exported.format).toBe("trajectonomics-account-export")
	expect(exported.version).toBe(1)

	const cookies = await page.context().cookies()
	const session = cookies.find((cookie) => cookie.name === "better-auth.session_token")
	if (session === undefined) throw new Error("the sign-in left no session cookie to look for")
	const token = session.value.split(".")[0] ?? ""
	expect(token).not.toBe("")
	expect(text).not.toContain(token)
})
