import { expect, type Page, test } from "@playwright/test"
import { heroBoxes } from "./openjot-hero-boxes"
import { OPENJOT_PAGES, openPage, type PageUnderTest } from "./pages"

const ENGLISH = OPENJOT_PAGES[0]
const THAI = OPENJOT_PAGES[1]
if (ENGLISH === undefined || THAI === undefined) throw new Error("the Site lacks an OpenJot page")

/** The left edge the sections below the hero share, so the copy can line up with them. */
async function sectionLeft(page: Page): Promise<number> {
	return page.evaluate(() => {
		const inner = document.querySelector(".section-inner")
		if (inner === null) return 0
		const style = getComputedStyle(inner)
		return inner.getBoundingClientRect().left + parseFloat(style.paddingLeft)
	})
}

/** The hero holds the one sign-up, and the #install anchor lands on it (ADR 0046, ADR 0049). */
test("the sign-up is inside the hero, and the #install anchor lands on it", async ({ page }) => {
	await openPage(page, ENGLISH)
	await expect(page.locator("[data-hero] #testers")).toHaveCount(1)
	await expect(page.locator("#testers .openjot-tester-progress")).toHaveCount(1)
	await expect(page.locator('a[href*="openjot/download"]')).toHaveCount(0)
	await expect(page.locator("[data-hero] .openjot-actions")).toHaveCount(0)
	await expect(page.locator("#install #testers")).toHaveCount(1)
	await page.goto(`${ENGLISH.path}#install`)
	await expect(page.locator("#install")).toHaveCount(1)
	await expect(page.locator("#testers")).toBeInViewport()
	// The page does not scroll sideways on the way there either.
	const overflow = await page.evaluate(() => ({
		client: document.documentElement.clientWidth,
		document: document.documentElement.scrollWidth,
	}))
	expect(overflow.document).toBeLessThanOrEqual(overflow.client)
})

test("the copy sits beside a phone, and the sign-up's button is in the view at 1280 × 800", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openPage(page, ENGLISH)
	const m = await heroBoxes(page)
	expect(m.headline, "the headline is present").not.toBeNull()
	expect(m.phone, "the phone is present").not.toBeNull()
	expect(m.label, "the phone's label is present").not.toBeNull()
	expect(m.headline?.right, "the headline ends before the phone").toBeLessThan(m.phone?.left ?? 0)
	expect(m.submit?.right, "the sign-up ends before the phone").toBeLessThan(m.phone?.left ?? 0)
	expect(m.headline?.left, "the headline lines up with the sections below").toBeCloseTo(
		await sectionLeft(page),
		0,
	)
	expect(m.submit?.bottom, "the submit button is inside the view").toBeLessThanOrEqual(
		m.innerHeight,
	)
	expect(m.label?.bottom, "the Try the app label is inside the view").toBeLessThanOrEqual(
		m.innerHeight,
	)
})

for (const [name, underTest] of [
	["EN", ENGLISH],
	["TH", THAI],
] as const satisfies readonly (readonly [string, PageUnderTest])[]) {
	test(`two columns without sideways scroll at 1024 × 768 (${name})`, async ({ page }) => {
		await page.setViewportSize({ width: 1024, height: 768 })
		await openPage(page, underTest)
		const m = await heroBoxes(page)
		expect(m.headline?.right, "the headline ends before the phone").toBeLessThan(m.phone?.left ?? 0)
		expect(m.scrollWidth, "no horizontal overflow").toBeLessThanOrEqual(m.clientWidth + 1)
	})
}

test("the phone follows the sign-up and is centred at 390 × 844", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 })
	await openPage(page, ENGLISH)
	const m = await heroBoxes(page)
	expect(m.phone?.top, "the phone starts below the sign-up's button").toBeGreaterThanOrEqual(
		m.submit?.bottom ?? Number.POSITIVE_INFINITY,
	)
	expect(
		Math.abs(((m.phone?.left ?? 0) + (m.phone?.right ?? 0)) / 2 - m.clientWidth / 2),
		"the phone is centred",
	).toBeLessThan(2)
	expect(m.scrollWidth, "no horizontal overflow").toBeLessThanOrEqual(m.clientWidth + 1)
})
