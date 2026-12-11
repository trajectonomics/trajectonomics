import { expect, test } from "@playwright/test"
import { openHosted } from "./hosted"

// #1659: Tab starts in the navigation, not in the demo notice above it. The shell draws the notice after the
// top bar in the page order and keeps it visually on top, so at a phone width the first stop is the menu
// button and at a wide screen a stop in the sidebar; the notice's links come after navigation.
for (const width of [360, 1280] as const) {
	test(`hosted: Tab reaches navigation before the demo notice at ${width}px, and the notice still draws on top`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 800 })
		await openHosted(page, "/")

		const noteBox = await page.getByRole("note", { name: "About this demo" }).boundingBox()
		const bannerBox = await page.getByRole("banner").boundingBox()
		expect(
			noteBox?.y ?? Number.POSITIVE_INFINITY,
			"the notice is above the top bar on screen",
		).toBeLessThan(bannerBox?.y ?? 0)

		interface Stop {
			readonly label: string
			readonly inNotice: boolean
			readonly inNavigation: boolean
		}
		const stops: Stop[] = []
		let noticeRing = ""
		for (let press = 0; press < 24; press++) {
			await page.keyboard.press("Tab")
			const stop = await page.evaluate(() => {
				const element = document.activeElement as HTMLElement | null
				if (element === null || element === document.body) return null
				return {
					label:
						element.getAttribute("aria-label") ??
						element.textContent?.trim().replace(/\s+/g, " ").slice(0, 60) ??
						"",
					inNotice: element.closest('[role="note"]') !== null,
					inNavigation:
						element.closest("#page-menu") !== null ||
						element.getAttribute("aria-label") === "Open the menu",
					outline: getComputedStyle(element).outlineStyle,
				}
			})
			if (stop === null) continue
			stops.push(stop)
			if (stop.label.startsWith("Get OpenRetire")) noticeRing = stop.outline
		}
		expect(
			stops[0]?.inNavigation,
			`the first Tab stop is navigation: ${JSON.stringify(stops)}`,
		).toBe(true)
		expect(
			stops[0]?.inNotice,
			`the first Tab stop is not the notice: ${JSON.stringify(stops)}`,
		).toBe(false)
		const noticeIndex = stops.findIndex((stop) => stop.inNotice)
		expect(
			noticeIndex,
			`the notice joins Tab after navigation: ${JSON.stringify(stops)}`,
		).toBeGreaterThan(0)
		expect(noticeRing, "the notice's Get OpenRetire link draws a focus ring").toBe("solid")
	})
}
