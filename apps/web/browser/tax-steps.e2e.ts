import { test } from "@playwright/test"
import { openDemo, THEMES } from "./demo"
import { taxStepsCheck } from "./tax-steps"

// The Tax page's checklist on the Demo: the figures are the CLI's, and a skip is kept in this browser.
// The card is walked at a phone's and a desktop's width in both themes, and its flow is captured.
const WIDTHS_PX = [360, 1280] as const

for (const width of WIDTHS_PX) {
	for (const theme of THEMES) {
		test(`the Tax checklist fits ${width}px in ${theme} and a skip survives a reload`, async ({
			page,
		}) => {
			await taxStepsCheck(page, (p, t) => openDemo(p, "/tax/", { theme: t }), theme, width, true)
		})
	}
}
