import { expect, test } from "@playwright/test"
import { openDemo } from "./demo"

// The FI page still states the CLI's warning notes in full, with the figure the Overview no longer badges.

test("the FI page states the warning note with its figure, below the sticky header", async ({
	page,
}) => {
	const viewportHeight = 800
	await page.setViewportSize({ width: 1280, height: viewportHeight })
	await openDemo(page, "/fi/?scenario=separate", { theme: "light" })

	const note = page
		.locator('li[id^="note-"]')
		.filter({ hasText: "29603.80 of Contributions could not be funded" })
		.first()
	await expect(note).toHaveCount(1)
	await note.scrollIntoViewIfNeeded()
	await expect(note).toContainText("29603.80")

	const header = await page.locator("header").first().boundingBox()
	const box = await note.boundingBox()
	expect(header, "the sticky header").not.toBeNull()
	expect(box, "the note's box").not.toBeNull()
	if (header === null || box === null) return

	expect(box.y, "the note starts below the header").toBeGreaterThanOrEqual(header.y + header.height)
	expect(box.y + box.height, "the note is in the viewport").toBeLessThanOrEqual(viewportHeight)
})
