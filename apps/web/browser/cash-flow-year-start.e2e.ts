import { readFileSync } from "node:fs"
import { expect, type Page, test } from "@playwright/test"
import { BASE_URL } from "./base-url"
import { chooseBeforeLoad } from "./demo"
import { outlineStyle, tabTo } from "./shell"
import { typeViewing } from "./viewing-date"

// "Year starts in" sends the viewer's start with the breakdown read (web ADR 0036, §6). These checks serve the
// Demo as the loopback Snapshot, but are not `?demo=1`: the session token and the read are this file's own answers.

const DEMO = readFileSync(new URL("../public/demo/snapshot.json", import.meta.url), "utf8")
// No Demo breakdown file exists for a start other than January. These checks read the request, not the figures,
// so the Demo's 2030 file (start 1) stands in for the answer and its run states January.
const BREAKDOWN = readFileSync(
	new URL("../demo-breakdown/base/1/2030.json", import.meta.url),
	"utf8",
)

/** Serves the Demo as the loopback Snapshot and answers the session; the caller answers the read. */
async function loopback(page: Page): Promise<void> {
	await chooseBeforeLoad(page, { theme: "light" })
	await page.route(/\/snapshot\.json$/, (route) =>
		route.fulfill({ contentType: "application/json", body: DEMO }),
	)
	await page.route(/\/edit-session$/, (route) => route.fulfill({ json: { token: "browser" } }))
}

/** Answers each breakdown read with the Demo file, keeping its request body for the assertion. */
async function hearReads(page: Page, bodies: unknown[]): Promise<void> {
	await page.route(/\/reread$/, (route) => {
		bodies.push(JSON.parse(route.request().postData() ?? "{}"))
		return route.fulfill({ contentType: "application/json", body: BREAKDOWN })
	})
}

test("a stored April start asks for the Reporting year of the viewing month", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await page.addInitScript(() => localStorage.setItem("traj.yearStart", "4"))
	await loopback(page)
	const bodies: unknown[] = []
	await hearReads(page, bodies)

	await page.goto(`${BASE_URL}/cash-flow/?span=year&at=2026-06`)
	await expect.poll(() => bodies.length).toBe(1)
	expect(bodies).toEqual([{ breakdown: { plan: "base", yearStart: 4, year: 2026 } }])
	await expect(page.getByText("The demo shows years from January.")).toHaveCount(0)

	// One finished read of this plan and start serves another year: moving the month sends nothing. The stand-in
	// answer is the Demo's January file, which states months and no year totals, so the view says it has no year;
	// a real April answer would name Apr 2028 to Mar 2029. This check is about the request.
	await typeViewing(page, "2028-06")
	await expect(page).toHaveURL(/at=2029-03/)
	await expect(page.getByRole("heading", { name: "No year to show" })).toBeVisible()
	expect(bodies).toHaveLength(1)
})

test("choosing April on Display reaches Cash flow without a reload and sends four", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await loopback(page)
	const bodies: unknown[] = []
	await hearReads(page, bodies)

	await page.goto(`${BASE_URL}/settings/display/`)
	await page.locator("#year-start").selectOption("4")
	expect(await page.evaluate(() => localStorage.getItem("traj.yearStart"))).toBe("4")
	await page
		.getByRole("navigation", { name: "Pages" })
		.getByRole("link", { name: "Cash flow" })
		.click()
	await expect.poll(() => bodies.length).toBe(1)
	expect(bodies).toEqual([{ breakdown: { plan: "base", yearStart: 4, year: 2026 } }])
})

test("the year-start select shows a ring when the keyboard reaches it", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await loopback(page)
	await page.goto(`${BASE_URL}/settings/display/`)
	const select = page.locator("#year-start")
	await tabTo(page, select)
	expect(await outlineStyle(select)).toBe("solid")
})
