import { expect, test } from "@playwright/test"
import { HOSTED_PREFIX } from "./base-url"
import { failures, logRequests, openHosted, strays } from "./hosted"

// The hosted Demo holds each Reporting year's months as a static file (web ADR 0036, §4, slice 10b):
// a month outside the first year is read from its own file, and nothing leaves the hosted build.

const BREAKDOWN = `${HOSTED_PREFIX}/demo/breakdown/base/1/2030.json`

test("hosted Cash flow reads the months of Jun 2030 from its own file", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	const requests = logRequests(page)
	await openHosted(page, "/cash-flow/", "light", "?cash=month&at=2030-06")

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
