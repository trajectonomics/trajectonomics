import { expect, type Page, test } from "@playwright/test"
import { OPENJOT_PAGES, openPage } from "./pages"

/** The English OpenJot page, which every check here reads. */
const ENGLISH_OPENJOT = OPENJOT_PAGES[0]
if (ENGLISH_OPENJOT === undefined) throw new Error("the Site has no English OpenJot page")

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

test("the Demo loads on click, takes a new record, and a scan imports slips", async ({ page }) => {
	const violations = await recordViolations(page)
	const consoleErrors: string[] = []
	page.on("console", (message) => {
		if (message.type() === "error") consoleErrors.push(message.text())
	})
	const requests: string[] = []
	page.on("request", (request) => requests.push(request.url()))

	await openPage(page, ENGLISH_OPENJOT)
	// At 1280 × 720 the first-visit cookie card covers the Demo keypad's centre, so the card moves out of the way.
	await page.addStyleTag({ content: ".consent { position: static; }" })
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
	await app.getByRole("button", { name: "Save", exact: true }).click()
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

test("the page is the hero, its trust strip, the sign-up, the walkthrough, the features and the review: four facts, the chips, and no FAQ", async ({
	page,
}) => {
	await openPage(page, ENGLISH_OPENJOT)
	await expect(page.locator("[data-hero] .trust-item")).toHaveText([
		"Slips become records",
		"Sorts itself",
		"On your phone by default",
		"Free, no ads",
	])
	await expect(page.locator("#install #testers form")).toHaveCount(1)
	await expect(page.locator("#install .openjot-app").first()).toBeVisible()
	await expect(page.locator("#how .how-step-name")).toHaveText([
		"Slips in your album",
		"Logged and sorted",
		"The summary, at once",
	])
	await expect(page.locator("#openjot-capabilities .feature-title")).toHaveCount(12)
	await expect(page.locator("#review blockquote")).toContainText("out of budget")
	await expect(page.locator("#openjot-faq, #openjot-closing")).toHaveCount(0)
	await expect(page.locator('script[type="application/ld+json"]')).not.toContainText("FAQPage")
})
