import { readFileSync } from "node:fs"
import { expect, test } from "@playwright/test"
import { BASE_URL } from "./base-url"
import { chooseBeforeLoad } from "./demo"

// A live month's read waits for the page's session token (web ADR 0036 §5). The Demo is served as the
// loopback Snapshot, but this is not `?demo=1`: the token and one year's figures are this check's own answers.

const DEMO = readFileSync(new URL("../public/demo/snapshot.json", import.meta.url), "utf8")
const BREAKDOWN = readFileSync(
	new URL("../demo-breakdown/base/1/2030.json", import.meta.url),
	"utf8",
)

test("a waiting month sends one read when the session token arrives", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await chooseBeforeLoad(page, { theme: "light" })
	await page.route(/\/snapshot\.json$/, (route) =>
		route.fulfill({ contentType: "application/json", body: DEMO }),
	)
	let posts = 0
	await page.route(/\/reread$/, (route) => {
		posts += 1
		return route.fulfill({ contentType: "application/json", body: BREAKDOWN })
	})
	// The token is held until the page has said it waits, so no runner's timing can skip the wait.
	let release = (): void => {}
	const held = new Promise<void>((resolve) => {
		release = resolve
	})
	await page.route(/\/edit-session$/, async (route) => {
		await held
		await route.fulfill({ json: { token: "browser" } })
	})

	await page.goto(`${BASE_URL}/cash-flow/?span=month&at=2030-06`)
	await expect(page.getByText("Waiting for traj…")).toBeVisible()
	expect(posts, "nothing is read before the token").toBe(0)
	release()
	await expect(page.locator("[data-month-strip]")).toBeVisible()
	await expect(page.locator("[data-focus-heading]")).toContainText(
		"Where does your money go in Jun 2030?",
	)
	expect(posts).toBe(1)
})
