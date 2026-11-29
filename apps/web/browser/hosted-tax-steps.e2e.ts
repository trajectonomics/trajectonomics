import { test } from "@playwright/test"
import { THEMES } from "./demo"
import { openHosted } from "./hosted"
import { taxStepsCheck } from "./tax-steps"

// The hosted Demo has no server and no Edits: a skip is still this browser's, and the card still fits.
const WIDTHS_PX = [360, 1280] as const

for (const width of WIDTHS_PX) {
	for (const theme of THEMES) {
		test(`hosted Tax checklist fits ${width}px in ${theme} and a skip survives a reload`, async ({
			page,
		}) => {
			await taxStepsCheck(page, (p, t) => openHosted(p, "/tax/", t), theme, width)
		})
	}
}
