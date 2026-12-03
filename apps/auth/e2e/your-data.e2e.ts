import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { answerConsent, signUp } from "./people"

/** The headings Your data v1 puts on the page, in ADR 0008's order. */
const ENGLISH_HEADINGS = [
	"Sign-in methods",
	"Passkeys",
	"Connected apps",
	"Email updates",
	"Consent history",
	"AI-usage contributions",
	"Sync",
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
	"ดาวน์โหลดข้อมูลทั้งหมด",
	"ลบบัญชี",
] as const

test("the account page is Your data v1, in the decided order", async ({ page }) => {
	await signUp(page)
	await answerConsent(page)
	await page.goto("/account/")
	await expect(page.locator("h1")).toHaveText("E2E Person")
	await expect(page.locator(".account h2")).toHaveText([...ENGLISH_HEADINGS])
})

test("the Thai account page has the same sections, in the same order", async ({ page }) => {
	await signUp(page)
	await answerConsent(page, false, "th")
	await page.goto("/th/account/")
	await expect(page.locator("h1")).toHaveText("E2E Person")
	await expect(page.locator(".account h2")).toHaveText([...THAI_HEADINGS])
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

test("Sync has its address and badge, and AI usage links to the data site", async ({ page }) => {
	await signUp(page)
	await answerConsent(page)
	await page.goto("/account/")
	const sync = page.locator("#sync")
	await expect(sync).toContainText("Coming soon")
	await expect(sync).toContainText("Records stay on each phone until Sync arrives.")
	await expect(page.getByRole("link", { name: "See yours on the data site" })).toHaveAttribute(
		"href",
		"https://trajectonomics.com/data/me",
	)
})

test("OpenJot's #sync address survives sign-in and lands on the Sync card", async ({ page }) => {
	// Signed out: the guard carries the fragment in `next`, so the sign-in comes back to it.
	await page.goto("/account/#sync")
	await expect(page).toHaveURL(/\/sign-in\/\?next=%2Faccount%2F%23sync$/)

	// Signed in with no answer yet: the guard sends the person to the first-sign-in question, still
	// carrying the fragment, and answering it follows `next` back to the Sync card.
	await signUp(page)
	await page.goto("/account/#sync")
	await expect(page).toHaveURL(/\/welcome\/\?next=%2Faccount%2F%23sync$/)
	await page.getByRole("button", { name: "Continue" }).click()
	await expect(page).toHaveURL(/\/account\/#sync$/)
	// The sections paint after the browser looked for the fragment; the page follows it itself.
	await expect(page.locator("#sync")).toBeInViewport()
	await expect(page.locator("#sync")).toBeFocused()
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
