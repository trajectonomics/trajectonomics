import { expect, test } from "@playwright/test"
import { chooseBeforeLoad, openDemo, SCREENSHOTS, settle } from "./demo"
import { measureOverflow } from "./fit"
import { startNoLedger } from "./no-ledger"
import { scratchTraj } from "./scratch-cli"

// The steps to a more accurate plan (web ADR 0032): Home's card ticks the steps the plan already does, and every
// unticked step is its own link. Its footer opens the full list on the Plan page, which a phone shows without a
// sideways scroll.
test("Home's card ticks the steps and opens the list on the Plan page, which fits a 360px screen", async ({
	page,
}) => {
	await page.setViewportSize({ width: 360, height: 780 })
	await openDemo(page, "/?scenario=base", {})
	const card = page.getByRole("region", { name: "Make this plan more accurate" })
	await expect(card).toBeVisible()
	await expect(card).toContainText("6 of 8 done")
	await expect(card.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "6")
	await expect(
		card.getByRole("link", { name: /^To do: Label each income for tax/ }),
	).toHaveAttribute("href", "/income/?scenario=base&demo=1")
	const home = await measureOverflow(page, true)
	expect(home.scrollWidth, "Home").toBeLessThanOrEqual(home.innerWidth)

	await card.getByRole("link", { name: "What this plan assumes →" }).click()
	await expect(page).toHaveURL(/\/projection\/\?scenario=base&demo=1#assumed$/)
	const list = page.locator("section#assumed")
	const heading = list.getByRole("heading", { level: 2, name: "Make this plan more accurate" })
	await expect(heading, "the list, scrolled to").toBeInViewport()
	await expect(list, "the steps").toContainText("closer to yours")
	await expect(list.getByRole("button", { name: /^Keep/ })).toHaveCount(0)
	const header = await page.locator("header").first().boundingBox()
	const box = await heading.boundingBox()
	expect(box?.y, "below the sticky header").toBeGreaterThanOrEqual(
		(header?.y ?? 0) + (header?.height ?? 0),
	)
	const plan = await measureOverflow(page, true)
	expect(plan.scrollWidth, "the Plan page").toBeLessThanOrEqual(plan.innerWidth)
})

test("the checklist card is photographed at 360px and 1280px", async ({ page }) => {
	for (const width of [360, 1280]) {
		await page.setViewportSize({ width, height: 800 })
		await openDemo(page, "/?scenario=base", {})
		const card = page.getByRole("region", { name: "Make this plan more accurate" })
		await expect(card).toBeVisible()
		await card.screenshot({ path: `${SCREENSHOTS}/accuracy-card-${width}.png` })
	}
})

// Keep on a scratch ledger (#882): pressing Keep states the template's inflation in the plan, so after a reload
// the item is gone from the list and from `scenario show` — the Edit persisted it, not only the page. This check
// spawns its own seeded server (the start-gate pattern): the shared scratch server's plans are forks of the
// Demo's, which carry no template default to press Keep on, and this file's Demo checks stay in `chromium`.
test("pressing Keep on a template default removes it for good on a scratch ledger", async ({
	page,
}) => {
	test.setTimeout(240_000)
	const { server, stop } = await startNoLedger("plan")
	try {
		await page.setViewportSize({ width: 360, height: 800 })
		await chooseBeforeLoad(page)
		await page.goto(`${server.url}projection/?scenario=${encodeURIComponent("My plan")}`)
		await settle(page)
		const list = page.locator("section#assumed")
		await expect(
			list.getByRole("heading", { level: 2, name: "Make this plan more accurate" }),
		).toBeVisible()
		const keep = list.getByRole("button", { name: /^Keep Inflation/ })
		await expect(keep).toBeVisible()
		const before = (await scratchTraj(server.traj, server.home, [
			"scenario",
			"show",
			"My plan",
		])) as { scenario: { assumed?: { path: string }[] } }
		expect(
			before.scenario.assumed?.map((item) => item.path),
			"before Keep",
		).toContain("economy.inflation")
		await keep.click()
		await expect(list.getByRole("button", { name: /^Keep Inflation/ }), "after Keep").toHaveCount(
			0,
			{ timeout: 120_000 },
		)
		await page.reload()
		await settle(page)
		await expect(
			page.locator("section#assumed").getByRole("button", { name: /^Keep Inflation/ }),
			"after a reload",
		).toHaveCount(0)
		const shown = (await scratchTraj(server.traj, server.home, [
			"scenario",
			"show",
			"My plan",
		])) as { scenario: { assumed?: { path: string }[] } }
		expect(shown.scenario.assumed?.map((item) => item.path)).not.toContain("economy.inflation")
	} finally {
		await stop()
	}
})

test("an address that names the list lands on it once the figures are drawn", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 780 })
	await chooseBeforeLoad(page)
	await page.goto("/projection/?scenario=base&demo=1#assumed")
	await settle(page)
	await expect(page.locator("section#assumed")).toBeInViewport()
})
