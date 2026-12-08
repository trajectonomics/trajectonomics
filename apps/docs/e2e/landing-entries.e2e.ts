import {
	agentPrompt,
	agentRoutes,
	COPIED_LABEL,
	COPY_FAILED_LABEL,
	COPY_PROMPT_LABEL,
} from "../src/lib/agent-start"
import { SITE_ORIGIN } from "../src/lib/site"
import { DOCS_BASE_PATH, TABS, tabUrl } from "../src/lib/tabs"
import { openSearch, otherTab, searchTerm, waitForIsland } from "./docs-portal"
import { expect, test } from "./fixtures"

const LANDING_PATH = `${DOCS_BASE_PATH}/`

test("the Landing Page has one entry per Tab, each linking to its Tab", async ({ page }) => {
	await page.goto(LANDING_PATH)

	// The hero's start links lead into the Tabs too, so the entries are counted in their own section.
	const entries = page
		.locator("#audiences")
		.locator(TABS.map((tab) => `a[href="${tabUrl(tab)}"]`).join(", "))
	await expect(entries).toHaveCount(TABS.length)
	for (const tab of TABS) {
		await expect(page.getByRole("link", { name: tab.entry, exact: true })).toHaveAttribute(
			"href",
			tabUrl(tab),
		)
	}
})

test("each audience entry says what its reader gets", async ({ page }) => {
	await page.goto(LANDING_PATH)

	for (const tab of TABS) {
		const link = page.getByRole("link", { name: tab.entry, exact: true })
		const descriptionId = await link.getAttribute("aria-describedby")
		expect(descriptionId, `${tab.folder} entry describes its reader's next step`).not.toBeNull()
		await expect(page.locator(`#${descriptionId}`)).toHaveText(tab.description)
	}
})

test("an audience entry opens its Tab", async ({ page }) => {
	const tab = otherTab(TABS[0])
	await page.goto(LANDING_PATH)

	await page.getByRole("link", { name: tab.entry, exact: true }).click()

	await expect(page).toHaveURL(tabUrl(tab))
})

test("search opens on the Landing Page and does not offer the Landing Page", async ({ page }) => {
	await page.goto(LANDING_PATH)

	await openSearch(page)
	await page.getByRole("combobox", { name: "Search" }).fill(searchTerm(TABS[0]))

	await expect(page.getByRole("option").first()).toBeVisible()
	await expect(page.getByRole("option").filter({ hasText: "Trajectonomics Docs" })).toHaveCount(0)
})

test("Copy prompt puts the Agent prompt on the clipboard and says so", async ({
	page,
	context,
}) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"])
	await page.goto(LANDING_PATH)
	await waitForIsland(page)

	await page.getByRole("button", { name: COPY_PROMPT_LABEL, exact: true }).click()

	await expect(page.getByRole("button", { name: COPIED_LABEL, exact: true })).toBeVisible()
	await expect(page.getByRole("status").filter({ hasText: "prompt copied" })).toHaveCount(1)
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(agentPrompt(SITE_ORIGIN))
})

test("the Landing Page shows the prompt it copies and each Agent route with its own copy control", async ({
	page,
}) => {
	await page.goto(LANDING_PATH)

	await expect(page.locator("[data-agent-prompt]")).toHaveText(agentPrompt(SITE_ORIGIN))
	for (const route of agentRoutes(SITE_ORIGIN)) {
		await expect(page.getByText(route.snippet, { exact: true })).toBeVisible()
		await expect(
			page.getByRole("button", { name: `Copy ${route.title}`, exact: true }),
		).toBeVisible()
	}
})

test("Copy prompt says so when the browser refuses the clipboard", async ({ page }) => {
	await page.addInitScript(() => {
		Object.defineProperty(navigator, "clipboard", {
			value: { writeText: () => Promise.reject(new Error("denied")) },
		})
	})
	await page.goto(LANDING_PATH)
	await waitForIsland(page)

	await page.getByRole("button", { name: COPY_PROMPT_LABEL, exact: true }).click()

	await expect(page.getByRole("button", { name: COPY_FAILED_LABEL, exact: true })).toBeVisible()
	await expect(page.getByRole("status").filter({ hasText: "was not copied" })).toHaveCount(1)
})
