import { expect, type Page, test } from "@playwright/test"
import { openJotDictionaryFor } from "../src/lib/language/openjot-dictionary"
import { OPENJOT_PAGES, openPage } from "./pages"

/** The English OpenJot page, which every check here reads. */
const ENGLISH_OPENJOT = OPENJOT_PAGES[0]
if (ENGLISH_OPENJOT === undefined) throw new Error("the Site has no English OpenJot page")
const DICTIONARY = openJotDictionaryFor("en")

/** Record every Content-Security-Policy violation, in the page and in every frame it creates. */
async function recordViolations(page: Page): Promise<() => Promise<string[]>> {
	await page.addInitScript(() => {
		const seen: string[] = []
		;(window as unknown as { __violations: string[] }).__violations = seen
		document.addEventListener("securitypolicyviolation", (event) => {
			seen.push(`${event.violatedDirective} blocked ${event.blockedURI || "inline"}`)
		})
	})
	return async () => {
		const perFrame = await Promise.all(
			page
				.frames()
				.map((frame) =>
					frame.evaluate(
						() => (window as unknown as { __violations?: string[] }).__violations ?? [],
					),
				),
		)
		return perFrame.flat()
	}
}

test("the tour is gone: the four screenshots sit side by side", async ({ page }) => {
	await openPage(page, ENGLISH_OPENJOT)
	await expect(page.locator(".openjot-shot")).toHaveCount(4)
	for (const [index, image] of (await page.locator(".openjot-shot img").all()).entries()) {
		await expect(image).toBeVisible()
		await expect(page.locator(".openjot-shot-caption").nth(index)).toHaveText(
			DICTIONARY.screenCaptions[index] ?? "",
		)
	}
	await expect(page.locator(".openjot-tour, .openjot-chips")).toHaveCount(0)
})

test("the install help and the checksum sit in disclosures that are closed at first", async ({
	page,
}) => {
	await openPage(page, ENGLISH_OPENJOT)
	const trouble = page.locator("details[data-openjot-trouble]")
	const check = page.locator("details[data-openjot-check]")
	await expect(trouble).not.toHaveJSProperty("open", true)
	await expect(check).not.toHaveJSProperty("open", true)
	await trouble.locator("summary").click()
	await expect(trouble).toHaveJSProperty("open", true)
})

test("the Demo loads on click, takes a new record, and a scan imports slips", async ({ page }) => {
	const violations = await recordViolations(page)
	const consoleErrors: string[] = []
	page.on("console", (message) => {
		if (message.type() === "error") consoleErrors.push(message.text())
	})
	const requests: string[] = []
	page.on("request", (request) => requests.push(request.url()))

	await openPage(page, ENGLISH_OPENJOT)
	const start = page.locator("[data-phone-start]")
	await expect(start).toBeVisible()
	await expect(start).toHaveAttribute("href", "/openjot/demo/?lang=en")
	await expect(start.locator("img")).toHaveAttribute("fetchpriority", "high")
	await start.click()
	// The facade goes once the iframe has loaded, and the frame takes its place.
	await expect(page.locator("[data-phone-start]")).toHaveCount(0, { timeout: 20_000 })
	const app = page.frameLocator("iframe[data-phone-frame]")
	await expect(app.getByText("Today").first()).toBeVisible({ timeout: 20_000 })

	// Add a record with the keypad, then save it, exactly as a visitor would.
	await app.getByRole("button", { name: "Add Record" }).click()
	for (const digit of ["4", "3", "2", "1"]) {
		await app.getByRole("button", { name: digit, exact: true }).click()
	}
	// Save stays visible above the keypad (#1287), so there is no Done to press first.
	await app.getByRole("button", { name: "Save" }).click()
	await expect(app.getByText("4,321").first()).toBeVisible({ timeout: 10_000 })

	// Scan slips: the fake Android bridge sends three slips through the app's own import path.
	await app.getByRole("button", { name: "More actions" }).click()
	await app.getByRole("button", { name: "Scan E-Slips" }).click()
	await expect(app.getByText(/Imported 3 · duplicates 0/)).toBeVisible({ timeout: 10_000 })

	// The Demo stays on the Site's origin and never calls its ingest, API, short-link or download paths.
	expect(requests.filter((url) => new URL(url).origin !== new URL(page.url()).origin)).toEqual([])
	expect(requests.some((url) => /\/openjot\/(ingest|api|go|download)/.test(url))).toBe(false)
	expect((await violations()).filter((line) => line.includes("blocked"))).toEqual([])
	expect(consoleErrors.filter((text) => text.includes("Content Security Policy"))).toEqual([])
})

test.describe("with JavaScript off", () => {
	test.use({ javaScriptEnabled: false, colorScheme: "light" })

	test("the poster stands in for the app and the note never appears", async ({ page }) => {
		await page.goto("/openjot/")
		await expect(page.locator("[data-inapp-banner]")).toBeHidden()
		// The script shows the facade; with no script the <noscript> poster is what renders.
		await expect(page.locator(".openjot-live-start")).toBeHidden()
		await expect(page.locator(".openjot-live-screen noscript img")).toBeVisible()
	})
})
