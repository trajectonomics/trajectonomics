import { expect, type Page, test } from "@playwright/test"
import { openDemo } from "./demo"

// The marker's transparent hit area sits under the focus label, so the answer stays a link to the FI page.
test("the answer link is clickable at both widths", async ({ page }) => {
	for (const width of [360, 1280]) {
		await page.setViewportSize({ width, height: 800 })
		await openDemo(page, "/", { theme: "light" })
		const link = page.locator("a[data-focus-answer]").first()
		await expect(link).toBeVisible()
		const onLink = await page.evaluate(() => {
			const answer = document.querySelector("a[data-focus-answer]")
			if (answer === null) return false
			const box = answer.getBoundingClientRect()
			const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
			return hit !== null && answer.contains(hit)
		})
		expect(onLink, `${width}px: the topmost element over the answer`).toBe(true)
		await link.click()
		await expect(page, `${width}px: the answer's destination`).toHaveURL(/\/fi\//)
	}
})

/** Opens a page and reports the answer's topmost element and the marker's z index. */
async function layers(page: Page): Promise<{ answer: boolean; slider: string }> {
	await openDemo(page, "/", { theme: "light" })
	return page.evaluate(() => {
		const answer = document.querySelector("a[data-focus-answer]")
		const slider = document.querySelector("[data-viewing-marker]")
		const box = answer?.getBoundingClientRect()
		const hit =
			box === undefined
				? null
				: document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
		return {
			answer: Boolean(hit && answer?.contains(hit)),
			slider: slider === null ? "" : getComputedStyle(slider).zIndex,
		}
	})
}

test("the slider stays focusable below the label", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	const { answer, slider } = await layers(page)
	expect(answer).toBe(true)
	expect(slider).not.toBe("auto")
	const control = page.getByRole("slider", { name: "Viewing date" })
	await control.focus()
	await expect(control).toBeFocused()
})
