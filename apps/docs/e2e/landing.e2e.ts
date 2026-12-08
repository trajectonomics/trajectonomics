import type { Locator } from "@playwright/test"
import { DOCS_BASE_PATH, TABS, tabUrl } from "../src/lib/tabs"
import { TRUST_FACTS } from "../src/lib/trust-facts"
import { expect, test } from "./fixtures"
import { TEST_VIEWPORT_HEIGHT_PX } from "./viewports"

const LANDING_PATH = `${DOCS_BASE_PATH}/`

/** The box a locator draws, in CSS pixels from the viewport's top-left corner. */
async function boxOf(locator: Locator) {
	const box = await locator.boundingBox()
	if (box === null) throw new Error("the element is not laid out")
	return box
}

test("the /docs mount reaches the Landing Page", async ({ page }) => {
	const response = await page.goto(DOCS_BASE_PATH)

	expect(response?.status()).toBe(200)
	await expect(page).toHaveURL(LANDING_PATH)
	await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
})

test("the Landing Page's header carries the two centred Tabs from lg up", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: TEST_VIEWPORT_HEIGHT_PX })
	await page.goto(LANDING_PATH)

	const tabs = page.locator("#nd-nav [data-shell-tabs] a")
	await expect(tabs).toHaveCount(TABS.length)
	for (const tab of TABS) {
		await expect(page.locator(`#nd-nav [data-shell-tabs] a[href="${tabUrl(tab)}"]`)).toBeVisible()
	}
	// The Landing Page belongs to no Tab, so neither is marked current.
	await expect(page.locator('#nd-nav [data-shell-tabs] a[aria-current="page"]')).toHaveCount(0)
})

test("the Landing Page's header drops the Tabs below lg", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: TEST_VIEWPORT_HEIGHT_PX })
	await page.goto(LANDING_PATH)

	await expect(page.locator("#nd-nav [data-shell-tabs] a").filter({ visible: true })).toHaveCount(0)
})

// The two viewports the first screen is held to (ADR 0021, the Site's ADR 0051).
for (const viewport of [
	{ width: 360, height: 780 },
	{ width: 1280, height: 800 },
]) {
	test(`the headline, the lede and the primary action sit in the first screen at ${viewport.width}×${viewport.height}`, async ({
		page,
	}) => {
		await page.setViewportSize(viewport)
		await page.goto(LANDING_PATH)

		const header = await boxOf(page.locator("#nd-nav"))
		const parts = [
			["headline", page.getByRole("heading", { level: 1 })],
			["lede", page.locator("[data-hero-lede]")],
			["primary action", page.locator("[data-hero-primary]")],
		] as const
		for (const [name, locator] of parts) {
			const box = await boxOf(locator)
			expect(box.y, `the ${name} starts below the fixed header`).toBeGreaterThanOrEqual(
				header.y + header.height,
			)
			expect(box.y + box.height, `the ${name} ends inside the first screen`).toBeLessThanOrEqual(
				viewport.height,
			)
		}
	})
}

test("the hero's picture sits beside its copy from 1024px and under it on a phone", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1024, height: TEST_VIEWPORT_HEIGHT_PX })
	await page.goto(LANDING_PATH)

	const copy = await boxOf(page.locator(".page-hero-copy"))
	const picture = await boxOf(page.locator(".page-hero-visual"))
	expect(copy.x + copy.width, "the copy column ends before the picture column").toBeLessThanOrEqual(
		picture.x,
	)

	await page.setViewportSize({ width: 390, height: TEST_VIEWPORT_HEIGHT_PX })
	const phoneCopy = await boxOf(page.locator(".page-hero-copy"))
	const phonePicture = await boxOf(page.locator(".page-hero-visual"))
	expect(phonePicture.y, "the picture sits under the copy on a phone").toBeGreaterThanOrEqual(
		phoneCopy.y + phoneCopy.height,
	)
})

test("the hero's copy comes before its picture in the reading and tab order", async ({ page }) => {
	await page.goto(LANDING_PATH)

	const copyFirst = await page.evaluate(() => {
		const primary = document.querySelector("[data-hero-primary]")
		const prompt = document.querySelector("[data-agent-prompt]")
		return (
			primary !== null &&
			prompt !== null &&
			(primary.compareDocumentPosition(prompt) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
		)
	})
	expect(copyFirst).toBe(true)
})

test("the hero has a filled primary link to the first Tab and a text link with an arrow to the second", async ({
	page,
}) => {
	await page.goto(LANDING_PATH)

	await expect(page.locator("[data-hero-primary]")).toHaveAttribute("href", tabUrl(TABS[0]))
	const secondary = page.locator(".page-hero-secondary")
	await expect(secondary).toHaveAttribute("href", tabUrl(TABS[1]))
	await expect(secondary.locator("svg")).toHaveCount(1)
})

test("the trust strip states three facts under the hero", async ({ page }) => {
	await page.goto(LANDING_PATH)

	const facts = page.locator(".trust-item")
	await expect(facts).toHaveCount(3)
	await expect(facts).toHaveText([...TRUST_FACTS])
})

test("the Landing Page has one h1 and one h2 per section", async ({ page }) => {
	await page.goto(LANDING_PATH)

	await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1)
	await expect(page.locator("[data-hero] h2")).toHaveCount(1)
	await expect(page.locator("#audiences h2")).toHaveCount(1)
	await expect(page.locator("#agent-routes h2")).toHaveCount(1)
})

test("the Landing Page ends with the Agent routes and carries no closing block", async ({
	page,
}) => {
	await page.goto(LANDING_PATH)

	await expect(page.getByRole("link", { name: "Source", exact: true })).toHaveCount(0)
	await expect(page.getByRole("link", { name: "License", exact: true })).toHaveCount(0)
	await expect(page.locator("#landing-body > section").last()).toHaveAttribute("id", "agent-routes")
})

test("the Landing Page has no sideways scroll at 320px", async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 })
	await page.goto(LANDING_PATH)

	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
	)
	expect(overflow, "pixels the page scrolls sideways").toBeLessThanOrEqual(0)
})
