import { expect, test } from "@playwright/test"
import { HOSTED_PREFIX } from "./base-url"
import { failures, logRequests, openHosted, strays } from "./hosted"

// The hosted Demo holds each Reporting year's months as a static file (web ADR 0036, §4, slice 10b):
// a month outside the first year is read from its own file, and nothing leaves the hosted build.

const BREAKDOWN = `${HOSTED_PREFIX}/demo/breakdown/base/1/2030.json`

test("hosted Cash flow reads the months of Jun 2030 from its own file", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	const requests = logRequests(page)
	await openHosted(page, "/cash-flow/", "light", "?span=month&at=2030-06")

	await expect(page.locator("[data-focus-heading]")).toContainText(
		"Where does your money go in Jun 2030?",
	)
	await expect(page.getByText("1 Jun 2030 to 30 Jun 2030.")).toBeVisible()
	await expect(page.locator("[data-month-strip]")).toBeVisible()

	const breakdowns = requests.seen
		.map((line) => new URL(line.split(" ")[1] ?? ""))
		.filter((url) => url.pathname.startsWith(`${HOSTED_PREFIX}/demo/breakdown/`))
		.map((url) => url.pathname)
	expect(breakdowns).toEqual([BREAKDOWN])
	expect(strays(requests), "requests that are not a GET under /demo/ of this origin").toEqual([])
	expect(failures(requests), "responses with an error status under /demo/").toEqual([])
})

test("a failed year can be retried: Try again reads the file and draws Jun 2030", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	let calls = 0
	await page.route("**/demo/breakdown/base/1/2030.json", async (route) => {
		calls += 1
		if (calls === 1) return route.fulfill({ status: 500, body: "unavailable" })
		return route.continue()
	})
	await openHosted(page, "/cash-flow/", "light", "?span=month&at=2030-06")

	const alert = page.getByRole("alert")
	await expect(alert).toContainText("The Dashboard could not load this year. Try again.")
	await expect(page.locator("[data-month-strip]")).toHaveCount(0)
	await page.locator("[data-breakdown-retry]").focus()
	await page.keyboard.press("Enter")
	await expect(page.locator("[data-month-strip]")).toBeVisible()
	await expect(page.locator("[data-focus-heading]")).toContainText(
		"Where does your money go in Jun 2030?",
	)
	expect(calls).toBe(2)
	// Try again removed its own button: focus is on the read's wrapper, with a ring a keyboard user sees.
	const wrapper = page.locator("[data-cashflow-read]")
	await expect(wrapper).toBeFocused()
	expect(await wrapper.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe("solid")
})

test("a stored year start is ignored on hosted Cash flow, with no note", async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem("traj.yearStart", "4"))
	await openHosted(page, "/cash-flow/", "light", "?span=year")
	await expect(page.getByText("The demo shows years from January.")).toHaveCount(0)
	await expect(page.locator("[data-focus-heading]")).toContainText(
		"Where does your money go in 2026?",
	)
})

test("hosted Settings → Display keeps the year-start select off, with a reason", async ({
	page,
}) => {
	await openHosted(page, "/settings/display/", "light")
	const select = page.locator("#year-start")
	await expect(select).toBeDisabled()
	const title = await select.getAttribute("title")
	expect(title).toBeTruthy()
	expect(title).toContain("traj dashboard")
})
