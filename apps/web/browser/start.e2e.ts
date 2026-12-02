import { test } from "@playwright/test"
import { chooseBeforeLoad, SCREENSHOTS } from "./demo"
import { startNoLedger } from "./no-ledger"
import { walkStopAndLife } from "./start-stop-walk"
import { walkToStop } from "./start-walk"

// The first run, on a home with no ledger (design A): Welcome, Start, the six-step setup's screens, and the one page
// after them. The suite's own servers all have a ledger, so this check spawns its own no-ledger server under a fresh
// scratch home, one per width. Stop and Your life are the last two screens (design PR 12).
const WIDTHS_PX = [360, 1280] as const
const HEIGHT_PX = 800

for (const width of WIDTHS_PX) {
	test(`a new ledger runs from Welcome to Your life at ${width}px`, async ({ page }) => {
		test.setTimeout(300_000)
		const { server, stop } = await startNoLedger()
		const shoot = async (name: string): Promise<void> => {
			await page.mouse.move(0, 0)
			await page.evaluate(() => window.scrollTo(0, 0))
			await page.screenshot({ path: `${SCREENSHOTS}/start/${width}/${name}`, fullPage: true })
		}
		try {
			await page.setViewportSize({ width, height: HEIGHT_PX })
			await chooseBeforeLoad(page)
			await walkToStop(page, server.url, shoot)
			await walkStopAndLife(page, server, width, shoot)
		} finally {
			await stop()
		}
	})
}
