import { expect, type Locator, type Page, test } from "@playwright/test"
import { openDemo } from "./demo"
import { outlineStyle } from "./shell"

// The Overview marker (web ADR 0033, slice 10): its slider is a control beside the aria-hidden chart,
// its keys draft a month before writing the address, and a drag writes once on release.

/** Opens Home with the marker and returns its slider. */
async function marker(page: Page, query = "/"): Promise<Locator> {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, query, { theme: "light" })
	const slider = page.getByRole("slider", { name: "Viewing date" })
	await expect(slider).toHaveCount(1)
	return slider
}

test("the slider sits outside the hidden chart, and ArrowRight writes the next month", async ({
	page,
}) => {
	const slider = await marker(page)
	expect(await slider.evaluate((element) => element.closest("[aria-hidden='true']") !== null)).toBe(
		false,
	)
	await expect(page.locator("[data-focus-answer]")).toHaveText("Oct 2026")
	await expect(page.locator("[data-focus-label]")).toContainText("1.21M · today")
	await slider.focus()
	await page.keyboard.press("ArrowRight")
	await expect(slider).toHaveAttribute(
		"aria-valuetext",
		/^Nov 2026, in 1 month, net worth [\d,]+\.\d{2} THB$/,
	)
	await expect(page).toHaveURL(/[?&]at=2026-11/)
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(/where you'll be in 1 month/)
})

test("PageUp moves twelve months, and Home drops the month from the address", async ({ page }) => {
	const slider = await marker(page)
	await slider.focus()
	await page.keyboard.press("PageUp")
	await expect(slider).toHaveAttribute("aria-valuetext", /^Oct 2027, in 1 year, net worth /)
	await expect(page).toHaveURL(/[?&]at=2027-10/)
	await page.keyboard.press("Home")
	await expect(slider).toHaveAttribute("aria-valuetext", /^Oct 2026, today, net worth /)
	await expect(page).not.toHaveURL(/[?&]at=/)
})

test("a drag follows the pointer but writes the address once, on release", async ({ page }) => {
	await page.addInitScript(() => {
		const replace = history.replaceState.bind(history)
		const counted = window as unknown as { markerWrites: number }
		counted.markerWrites = 0
		history.replaceState = (...args) => {
			counted.markerWrites += 1
			return replace(...args)
		}
	})
	const slider = await marker(page)
	const writes = (): Promise<number> =>
		page.evaluate(() => (window as unknown as { markerWrites: number }).markerWrites)
	const before = await writes()
	const box = (await slider.boundingBox())!
	const y = box.y + box.height / 2
	await page.mouse.move(box.x + box.width * 0.1, y)
	await page.mouse.down()
	await page.mouse.move(box.x + box.width * 0.6, y, { steps: 3 })
	await expect(slider).toHaveAttribute("aria-valuetext", /net worth /)
	expect(await writes(), "no write during the drag").toBe(before)
	await page.mouse.up()
	await expect(page).toHaveURL(/[?&]at=2042-04([&#]|$)/)
	expect(await writes(), "one write on release").toBe(before + 1)
})

test("at 360px a vertical swipe still scrolls, and the slider draws a solid focus ring", async ({
	page,
}) => {
	await page.setViewportSize({ width: 360, height: 800 })
	await openDemo(page, "/", { theme: "light" })
	const slider = page.getByRole("slider", { name: "Viewing date" })
	expect(await slider.evaluate((element) => getComputedStyle(element).touchAction)).toBe("pan-y")
	await slider.focus()
	expect(await outlineStyle(slider)).toBe("solid")
	const cdp = await page.context().newCDPSession(page)
	await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 })
	const box = (await slider.boundingBox())!
	const x = Math.round(box.x + box.width / 2)
	const y = Math.round(box.y + box.height * 0.75)
	await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] })
	for (let step = 1; step <= 5; step++) {
		await cdp.send("Input.dispatchTouchEvent", {
			type: "touchMove",
			touchPoints: [{ x, y: y - step * 40 }],
		})
	}
	await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
	expect(page.url(), "a vertical swipe writes no month").not.toContain("at=")
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"Hello there, this is your current situation",
	)
})
