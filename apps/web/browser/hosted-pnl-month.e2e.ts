import { expect, test } from "@playwright/test"
import { HOSTED_PREFIX } from "./base-url"
import { failures, filesRead, logRequests, openHosted, strays } from "./hosted"

// The hosted Demo reads one static file per viewing month (web ADR 0033): no server, no write path, and the
// figure is the CLI's from the same scratch ledger the Snapshot was read from.
test("hosted: a past month's P&L comes from its own static file and shows the CLI's figure", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	const requests = logRequests(page)
	await openHosted(page, "/net-worth/?at=2025-06")
	const card = page.locator('section[data-card="P&L, Jun 2025"]')
	await expect(card).toBeVisible()
	await expect(card).toContainText("Income less expenses")
	await expect(card).toContainText(/\d[\d,]*\.\d{2}/)
	expect(filesRead(requests)).toEqual([
		`${HOSTED_PREFIX}/demo/snapshot.json`,
		`${HOSTED_PREFIX}/demo/pnl/2025-06.json`,
	])
	expect(strays(requests)).toEqual([])
	expect(failures(requests)).toEqual([])
})
