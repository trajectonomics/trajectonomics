import { expect, type Page } from "@playwright/test"

/**
 * The checks every page's hero takes (ADR 0051), shared by `page-hero.e2e.ts`: the headline, the sub-line and the
 * primary action sit below the fixed header and inside the first screen; no page scrolls sideways; from 56.25 rem
 * the copy and the picture take two columns that do not overlap.
 */

/** The first screens the contract names, in CSS pixels: a phone, a tablet, a laptop and a desktop. */
export const FIRST_SCREENS = [
	{ name: "360 × 780", width: 360, height: 780 },
	{ name: "390 × 844", width: 390, height: 844 },
	{ name: "768 × 1024", width: 768, height: 1024 },
	{ name: "1024 × 768", width: 1024, height: 768 },
	{ name: "1280 × 800", width: 1280, height: 800 },
	{ name: "1440 × 900", width: 1440, height: 900 },
] as const

/** The widths from 56.25 rem up, where the copy and the picture share two columns. */
export const TWO_COLUMN_WIDTHS = [900, 1024, 1280, 1440] as const

/** What the first screen holds, each by the attribute the hero gives it. */
const FIRST_SCREEN_PARTS = [
	{ name: "headline", selector: "[data-hero-headline]" },
	{ name: "sub-line", selector: "[data-hero-lede]" },
	{ name: "primary action", selector: "[data-hero-primary]" },
] as const

/** The bottom edge of the fixed header: a part that starts above it is drawn under the header. */
async function headerBottom(page: Page): Promise<number> {
	const box = await page.locator("header.site-header").first().boundingBox()
	expect(box, "the header is drawn").not.toBeNull()
	return (box?.y ?? 0) + (box?.height ?? 0)
}

export async function expectOnFirstScreen(page: Page, height: number): Promise<void> {
	const headerEnd = await headerBottom(page)
	for (const part of FIRST_SCREEN_PARTS) {
		const box = await page.locator(part.selector).first().boundingBox()
		expect(box, `the ${part.name} is drawn`).not.toBeNull()
		if (box === null) continue
		expect(box.y, `the ${part.name} starts below the header`).toBeGreaterThanOrEqual(headerEnd)
		expect(box.y + box.height, `the ${part.name} ends inside the first screen`).toBeLessThanOrEqual(
			height,
		)
	}
}

export async function expectNoSidewaysScroll(page: Page): Promise<void> {
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
	)
	expect(overflow, "the page is no wider than the screen").toBeLessThanOrEqual(0)
}

/** The copy column ends before the picture column starts, so the two columns do not overlap. */
export async function expectTwoColumns(page: Page): Promise<void> {
	const copy = await page.locator(".page-hero-copy").first().boundingBox()
	const picture = await page.locator(".page-hero-visual").first().boundingBox()
	expect(copy, "the copy column is drawn").not.toBeNull()
	expect(picture, "the picture column is drawn").not.toBeNull()
	if (copy === null || picture === null) return
	expect(
		copy.x + copy.width,
		"the copy column ends before the picture column starts",
	).toBeLessThanOrEqual(picture.x + 1)
}
