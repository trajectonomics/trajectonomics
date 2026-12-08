import type { Page } from "@playwright/test"
import { DOCS_BASE_PATH } from "../src/lib/tabs"
import { NOT_FOUND_PATH, openPage } from "./built-site"
import { waitForIsland } from "./docs-portal"
import { expect, test } from "./fixtures"
import { TEST_VIEWPORT_HEIGHT_PX } from "./viewports"

const LANDING_PATH = `${DOCS_BASE_PATH}/`
const QUICKSTART_PATH = `${DOCS_BASE_PATH}/cli/`

/** A rendered box, in the page's viewport coordinates. */
interface Box {
	readonly x: number
	readonly y: number
	readonly width: number
	readonly height: number
}

/** Whether two rendered boxes share a pixel. */
function overlaps(left: Box, right: Box): boolean {
	return (
		left.x < right.x + right.width &&
		right.x < left.x + left.width &&
		left.y < right.y + right.height &&
		right.y < left.y + left.height
	)
}

/** The Mascot's box, after asserting a reader gets no words, focus or pointer from it. */
async function mascotBox(page: Page, pose: string): Promise<Box> {
	const image = page.locator(`img[data-mascot="${pose}"]`)
	await expect(image, `the ${pose} Mascot is on the page`).toHaveCount(1)
	await expect(image).toHaveAttribute("alt", "")
	await expect(image).toHaveAttribute("aria-hidden", "true")
	await expect(image).toHaveCSS("pointer-events", "none")
	const box = await image.boundingBox()
	if (box === null) throw new Error(`the ${pose} Mascot is laid out`)
	expect(box.width, `the ${pose} Mascot has width`).toBeGreaterThan(0)
	expect(box.height, `the ${pose} Mascot has height`).toBeGreaterThan(0)
	return box
}

/** Every line of text a heading renders, not its full-width block box. */
async function headingTextBoxes(page: Page): Promise<readonly Box[]> {
	return page.evaluate(() => {
		const boxes: Box[] = []
		for (const heading of document.querySelectorAll("h1, h2, h3")) {
			const range = document.createRange()
			range.selectNodeContents(heading)
			for (const rect of range.getClientRects()) {
				if (rect.width > 0 && rect.height > 0) {
					boxes.push({ x: rect.x, y: rect.y, width: rect.width, height: rect.height })
				}
			}
		}
		return boxes
	})
}

/** Assert the Mascot covers no heading's words on the page. */
async function expectClearOfHeadings(page: Page, pose: string, box: Box): Promise<void> {
	for (const heading of await headingTextBoxes(page)) {
		expect(overlaps(box, heading), `the ${pose} Mascot covers a heading`).toBe(false)
	}
}

/** Assert the image really loads, not only reserves its box. */
async function expectLoaded(page: Page, pose: string): Promise<void> {
	const image = page.locator(`img[data-mascot="${pose}"]`)
	await image.scrollIntoViewIfNeeded()
	await expect
		.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth))
		.toBeGreaterThan(0)
}

test("the Landing Page carries no Mascot, as the Site's hero has none (ADR 0021)", async ({
	page,
}) => {
	await openPage(page, LANDING_PATH)
	await expect(page.locator('img[src*="/mascot/"]')).toHaveCount(0)
})

for (const widthPx of [1280, 390]) {
	test(`the 404 page's Mascot sits above the heading and covers nothing at ${widthPx}px`, async ({
		page,
	}) => {
		await page.setViewportSize({ width: widthPx, height: TEST_VIEWPORT_HEIGHT_PX })
		await openPage(page, NOT_FOUND_PATH)
		await waitForIsland(page)

		const lost = await mascotBox(page, "lost")
		await expectClearOfHeadings(page, "lost", lost)
		await expectLoaded(page, "lost")
	})

	test(`the Quickstart's Mascot sits with the title and covers nothing at ${widthPx}px`, async ({
		page,
	}) => {
		await page.setViewportSize({ width: widthPx, height: TEST_VIEWPORT_HEIGHT_PX })
		await openPage(page, QUICKSTART_PATH)
		await waitForIsland(page)

		const chart = await mascotBox(page, "chart")
		await expectClearOfHeadings(page, "chart", chart)
		await expectLoaded(page, "chart")
	})
}
