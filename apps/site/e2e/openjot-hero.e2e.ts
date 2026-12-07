import { expect, type Page, test } from "@playwright/test"
import { openJotDictionaryFor } from "../src/lib/language/openjot-dictionary"
import { OPENJOT_PAGES, openPage, type PageUnderTest } from "./pages"

const ENGLISH = OPENJOT_PAGES[0]
const THAI = OPENJOT_PAGES[1]
if (ENGLISH === undefined || THAI === undefined) throw new Error("the Site lacks an OpenJot page")

/** The hero's boxes in the viewport the check set, so nothing here needs a scroll. */
async function heroBoxes(page: Page) {
	return page.evaluate(() => {
		const box = (selector: string) => {
			const element = document.querySelector(selector)
			if (element === null) return null
			const { left, right, top, bottom } = element.getBoundingClientRect()
			return { left, right, top, bottom }
		}
		const buttons = [...document.querySelectorAll(".openjot-actions a")].map(
			(element) => element.getBoundingClientRect().bottom,
		)
		return {
			headline: box("[data-hero-headline]"),
			lede: box("[data-hero-headline] + p"),
			lastButton: buttons.length > 0 ? Math.max(...buttons) : null,
			label: box(".openjot-live-label"),
			phone: box(".openjot-live-screen"),
			sectionLeft: (() => {
				const inner = document.querySelector(".section-inner")
				if (inner === null) return 0
				const style = getComputedStyle(inner)
				return inner.getBoundingClientRect().left + parseFloat(style.paddingLeft)
			})(),
			scrollWidth: document.documentElement.scrollWidth,
			innerWidth: window.innerWidth,
			innerHeight: window.innerHeight,
		}
	})
}

/** The hero's one action and the closing one both reach the sign-up section, not an APK (ADR 0046). */
test("the hero and closing actions land on the sign-up section, where the tester goal sits", async ({
	page,
}) => {
	await openPage(page, ENGLISH)
	const link = page.locator('.openjot-actions a[href="#testers"]')
	await expect(link).toHaveCount(1)
	await expect(page.locator(".openjot-actions a")).toHaveCount(1)
	await expect(link).toHaveText(openJotDictionaryFor("en").testerHeroLink)
	await expect(page.locator('#install a[href="#testers"]')).toHaveText(
		openJotDictionaryFor("en").testerHeroLink,
	)
	await expect(page.locator('a[href*="openjot/download"]')).toHaveCount(0)
	await expect(page.locator("#testers .openjot-tester-progress")).toHaveCount(1)
	await expect(page.locator("[data-hero] .openjot-tester-progress")).toHaveCount(0)
	await link.click()
	await expect(page.locator("#testers")).toBeInViewport()
})

test("the copy sits beside a phone whose label is in the first view at 1280 × 800", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openPage(page, ENGLISH)
	const m = await heroBoxes(page)
	expect(m.headline, "the headline is present").not.toBeNull()
	expect(m.phone, "the phone is present").not.toBeNull()
	expect(m.label, "the phone's label is present").not.toBeNull()
	expect(m.headline?.right, "the headline ends before the phone").toBeLessThan(m.phone?.left ?? 0)
	expect(m.headline?.left, "the headline lines up with the sections below").toBeCloseTo(
		m.sectionLeft,
		0,
	)
	for (const name of ["headline", "lede"] as const)
		expect(m[name]?.bottom, `the ${name} is inside the view`).toBeLessThanOrEqual(m.innerHeight)
	expect(m.lastButton, "the last button is inside the view").toBeLessThanOrEqual(m.innerHeight)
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
		expect(m.scrollWidth, "no horizontal overflow").toBeLessThanOrEqual(m.innerWidth + 1)
	})
}

test("the phone follows the buttons and is centred at 390 × 844", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 })
	await openPage(page, ENGLISH)
	const m = await heroBoxes(page)
	expect(m.phone?.top, "the phone starts below the buttons").toBeGreaterThanOrEqual(
		m.lastButton ?? Number.POSITIVE_INFINITY,
	)
	expect(
		Math.abs(((m.phone?.left ?? 0) + (m.phone?.right ?? 0)) / 2 - m.innerWidth / 2),
		"the phone is centred",
	).toBeLessThan(2)
	expect(m.scrollWidth, "no horizontal overflow").toBeLessThanOrEqual(m.innerWidth + 1)
})
