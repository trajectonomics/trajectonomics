import { expect, test } from "@playwright/test"
import { openDemo } from "./demo"

// Nothing on the Overview chart is a link (the owner's feedback): the big label follows the viewing date, and
// a click that starts on it must not open the FI page. The FI answer stays in the sr-only heading and navigation.

test("clicking the big label leaves the person on the Overview, at both widths", async ({
	page,
}) => {
	for (const width of [360, 1280]) {
		await page.setViewportSize({ width, height: 800 })
		await openDemo(page, "/", { theme: "light" })
		const label = page.locator("[data-focus-answer]")
		await expect(label).toBeVisible()
		expect(
			await label.evaluate((element) => element.closest("a")),
			`${width}px: no link`,
		).toBeNull()
		const box = (await label.boundingBox())!
		await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
		expect(new URL(page.url()).pathname, `${width}px: the path after the click`).toBe("/")
	}
})

test("the slider stays focusable beside the label", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/", { theme: "light" })
	const slider = page.getByRole("slider", { name: "Viewing date" })
	expect(await slider.evaluate((element) => getComputedStyle(element).zIndex)).not.toBe("auto")
	await slider.focus()
	await expect(slider).toBeFocused()
})
