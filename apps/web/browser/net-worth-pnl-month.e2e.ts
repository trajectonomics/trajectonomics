import { readFileSync } from "node:fs"
import { expect, type Page, test } from "@playwright/test"
import { BASE_URL } from "./base-url"
import { chooseBeforeLoad, SCREENSHOTS, settle } from "./demo"
import { measureOverflow } from "./fit"
import { skipMaskingCheck } from "./masking"

// The Net worth card reads the viewing month on demand (web ADR 0033). These checks serve the Demo as the
// loopback Snapshot and answer its one `/reread` with the Demo's own generated month file, so the figures are
// the CLI's. Nothing writes: the session and the read are answered here.
const DEMO = readFileSync(new URL("../public/demo/snapshot.json", import.meta.url), "utf8")
const PAST = readFileSync(new URL("../demo-pnl/2025-06.json", import.meta.url), "utf8")
const AS_OF = readFileSync(new URL("../demo-pnl/2026-10.json", import.meta.url), "utf8")

type Answer = (month: string) => string

/** Serves the Demo Snapshot and answers the session and the P&L month read. */
async function loopback(
	page: Page,
	answer: Answer = (month) => (month === "2026-10" ? AS_OF : PAST),
	hideAmounts = false,
): Promise<void> {
	await chooseBeforeLoad(page, { theme: "light", hideAmounts })
	await page.route(/\/snapshot\.json$/, (route) =>
		route.fulfill({ contentType: "application/json", body: DEMO }),
	)
	await page.route(/\/edit-session$/, (route) => route.fulfill({ json: { token: "browser" } }))
	await page.route(/\/reread$/, (route) => {
		const body = route.request().postDataJSON() as { pnlMonth?: { month: string } }
		expect(body.pnlMonth?.month).toMatch(/^\d{4}-\d{2}$/)
		return route.fulfill({
			contentType: "application/json",
			body: answer(body.pnlMonth?.month ?? ""),
		})
	})
}

async function open(page: Page, path: string): Promise<void> {
	await page.goto(`${BASE_URL}${path}`)
	await settle(page, "light")
}

test("the As-of month's card says it is to date", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await loopback(page)
	await open(page, "/net-worth/")
	await expect(page.getByRole("heading", { name: "P&L, Oct 2026 to date" })).toBeVisible()
	await expect(page.getByText("Income less expenses")).toBeVisible()
})

for (const width of [360, 1280] as const) {
	test(`a past month's card shows its title and a figure at ${width}px, with no sideways scroll`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 800 })
		await loopback(page)
		await open(page, "/net-worth/?at=2025-06")
		const card = page.locator('section[data-card="P&L, Jun 2025"]')
		await expect(card).toBeVisible()
		await expect(card.getByText("Income less expenses")).toBeVisible()
		await expect(card).toContainText(/\d[\d,]*\.\d{2}/)
		const fit = await measureOverflow(page, true)
		expect(fit.tables, "tables outside a scroll box").toEqual([])
		expect(fit.scrollWidth, "the page's scroll width").toBeLessThanOrEqual(fit.innerWidth)
		if (width === 360) {
			await card.screenshot({ path: `${SCREENSHOTS}/net-worth-pnl-month/360/past.png` })
		}
	})
}

test("a future month's card shows the note and no figures", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 })
	await loopback(page)
	await open(page, "/net-worth/?at=2030-07")
	const card = page.locator('section[data-card="P&L, Jul 2030"]')
	await expect(card).toBeVisible()
	await expect(card).toContainText("No ledger figures for a future month.")
	await expect(card.getByText("Income less expenses")).toHaveCount(0)
})

test("a refused read shows its message and a Try again", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await loopback(page, () =>
		JSON.stringify({
			ok: false,
			error: {
				code: "invalid_pnl_month",
				exitCode: 1,
				message: "Not a month this Snapshot holds.",
			},
		}),
	)
	await page.goto(`${BASE_URL}/net-worth/?at=2025-06`)
	await settle(page, "light")
	const card = page.locator('section[data-card="P&L, Jun 2025"]')
	await expect(card).toContainText("Not a month this Snapshot holds.")
	await expect(card.getByRole("button", { name: "Try again" })).toBeVisible()
})

test("Hide amounts masks the figures in the month's card", async ({ page }) => {
	skipMaskingCheck()
	await page.setViewportSize({ width: 1280, height: 800 })
	await loopback(page, undefined, true)
	await open(page, "/net-worth/?at=2025-06")
	const card = page.locator('section[data-card="P&L, Jun 2025"]')
	await expect(card).toContainText("•••••")
	await expect(card).not.toContainText(/\d[\d,]*\.\d{2}/)
})
