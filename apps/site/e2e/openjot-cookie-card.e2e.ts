import { expect, type Locator, test } from "@playwright/test"
import { OPENJOT_PAGES, openPage, PAGES } from "./pages"

// The cookie card sits bottom-right on OpenJot from 40 rem up, so it never covers the tester form in the hero
// (ADR 0028, amended 2026-12-07). Every other page keeps it bottom-left.

const ORGANISATION_HOME = PAGES[0]
if (ORGANISATION_HOME === undefined) throw new Error("the Site has no organisation home")

const CARD_VIEWPORTS = [
	{ width: 1280, height: 800 },
	{ width: 768, height: 1024 },
] as const

interface Box {
	readonly x: number
	readonly y: number
	readonly width: number
	readonly height: number
}

async function boxOf(locator: Locator): Promise<Box> {
	const box = await locator.boundingBox()
	if (box === null) throw new Error("the element has no box on the page")
	return box
}

function overlaps(a: Box, b: Box): boolean {
	return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

for (const underTest of OPENJOT_PAGES) {
	for (const viewport of CARD_VIEWPORTS) {
		test(`the cookie card clears the tester form at ${viewport.width}x${viewport.height} on the ${underTest.name}`, async ({
			page,
		}) => {
			await page.setViewportSize(viewport)
			await openPage(page, underTest)
			await expect(page.locator(".consent")).toBeVisible()
			const card = await boxOf(page.locator(".consent"))
			const email = await boxOf(page.locator("#testers input[type=email]"))
			const submit = await boxOf(page.locator("#testers form button"))
			expect(overlaps(card, email), "the card does not cover the email field").toBe(false)
			expect(overlaps(card, submit), "the card does not cover the submit button").toBe(false)
			expect(
				Math.abs(card.x + card.width - (viewport.width - 16)),
				"the card's right edge is 16 px from the viewport's right edge",
			).toBeLessThanOrEqual(1)
		})
	}
}

test("the organisation home keeps the cookie card bottom-left at 1280x800", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openPage(page, ORGANISATION_HOME)
	await expect(page.locator(".consent")).toBeVisible()
	const card = await boxOf(page.locator(".consent"))
	expect(
		Math.abs(card.x - 16),
		"the card's left edge is 16 px from the viewport's left edge",
	).toBeLessThanOrEqual(1)
})
