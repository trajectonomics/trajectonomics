import { expect, type Locator, type Page, test } from "@playwright/test"
import { openDemo } from "./demo"

// The Overview marker's gestures that must write nothing (web ADR 0033, slice 10): leaving the page before a key's
// write, and a drag the browser cancels or takes the pointer from. Its label shows the exact figure on hover.

/** Opens Home at 1280px, notes the id of the next pointer press, and returns the slider. */
async function marker(page: Page): Promise<Locator> {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/", { theme: "light" })
	const slider = page.getByRole("slider", { name: "Viewing date" })
	await slider.evaluate((element) => {
		element.addEventListener("pointerdown", (event) => {
			element.dataset["pressed"] = String((event as PointerEvent).pointerId)
		})
	})
	return slider
}

/** Presses on the slider and drags a quarter of its width, leaving the button held. */
async function dragPart(page: Page, slider: Locator): Promise<void> {
	const box = await slider.boundingBox()
	if (box === null) throw new Error("the slider has a box")
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
	await page.mouse.down()
	await page.mouse.move(box.x + box.width * 0.75, box.y + box.height / 2, { steps: 4 })
}

for (const type of ["pointercancel", "lostpointercapture"]) {
	test(`a drag ended by ${type} writes no month`, async ({ page }) => {
		const slider = await marker(page)
		await dragPart(page, slider)
		await slider.evaluate((element, name) => {
			const pointerId = Number(element.dataset["pressed"])
			element.dispatchEvent(new PointerEvent(name, { pointerId, bubbles: true }))
		}, type)
		// The release that follows must not write the month the cancelled drag had reached.
		await page.mouse.up()
		await page.waitForTimeout(600)
		expect(page.url()).not.toContain("at=")
	})
}

test("leaving Home before a key's write lands on the next page with no month", async ({ page }) => {
	const slider = await marker(page)
	// The Demo's route load is a few JS chunks under /_app/immutable/. Delay them so the key's 300 ms
	// write lands while the navigation is still in flight, which is the race that left the page on Home.
	await page.route("**/_app/immutable/**", async (route) => {
		await new Promise((resolve) => setTimeout(resolve, 600))
		await route.continue()
	})
	await slider.focus()
	await page.keyboard.press("ArrowRight")
	await page.getByRole("link", { name: "Net worth" }).first().click()
	await expect(page).toHaveURL(/\/net-worth\//)
	await page.waitForTimeout(600)
	expect(page.url()).not.toContain("at=")
})

test("the label is the element under the pointer, so its exact figure shows on hover", async ({
	page,
}) => {
	await marker(page)
	const label = page.locator("[data-viewing-marker-label]")
	await expect(label).toHaveAttribute("title", /THB/)
	const hit = await label.evaluate((element) => {
		const box = element.getBoundingClientRect()
		return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === element
	})
	expect(hit).toBe(true)
})
