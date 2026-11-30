import { expect, test } from "@playwright/test"
import { DEMO_SNAPSHOT, failures, logRequests, openHosted, snapshotsRead, strays } from "./hosted"

// The hosted Demo (web ADRs 0028, 0049): the one-plan MVP hides the top bar's plan section, so there is no menu
// outside `main` to fence. The pages keep answering by URL.

for (const path of ["/net-worth/", "/reports/"]) {
	test(`hosted: ${path} has no plan menu`, async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 800 })
		const requests = logRequests(page)
		await openHosted(page, path)
		await expect(page.getByRole("button", { name: /^Plan: .+\. Change plan$/ })).toHaveCount(0)
		await expect(page.getByRole("menu", { name: "Plans" })).toHaveCount(0)
		expect(strays(requests), "requests that are not a GET under /demo/ of this origin").toEqual([])
		expect(failures(requests), "responses with an error status under /demo/").toEqual([])
		expect(snapshotsRead(requests)).toEqual([DEMO_SNAPSHOT])
	})
}

test("hosted: the Plan's Tax tab shows every year, with no Edit", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 })
	const requests = logRequests(page)
	await openHosted(page, "/projection/", "light", "?items=tax")

	await expect(page.getByRole("tab", { name: /^Tax/ })).toHaveAttribute("aria-selected", "true")
	await expect(
		page.getByRole("table").filter({ hasText: "Tax years, figures in THB" }),
	).toBeVisible()
	await expect(page.getByRole("link", { name: "This year's tax →" })).toBeVisible()
	expect(strays(requests), "requests that are not a GET under /demo/ of this origin").toEqual([])
	expect(failures(requests), "responses with an error status under /demo/").toEqual([])
	expect(snapshotsRead(requests)).toEqual([DEMO_SNAPSHOT])
})

test("hosted: a compact card's drawer is a read of the facts, with no Edit", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	const requests = logRequests(page)
	await openHosted(page, "/projection/", "light", "?scenario=base&items=income")

	await page.locator('[role="tabpanel"] button[data-plan-item]').first().click()
	const drawer = page.locator("dialog[open]")
	await expect(drawer).toBeVisible()
	await expect(drawer.locator("dt").first()).toBeVisible()

	// The hosted build has no write path: no Save, no Make plan, no Add, and no form to type in.
	for (const name of [/^Save$/, /^Make plan$/, /^Add /]) {
		await expect(drawer.getByRole("button", { name })).toHaveCount(0)
	}
	await expect(drawer.locator("input, select, textarea")).toHaveCount(0)
	await expect(drawer.getByRole("button", { name: "Close the drawer" })).toBeEnabled()
	expect(strays(requests), "requests that are not a GET under /demo/ of this origin").toEqual([])
	expect(failures(requests), "responses with an error status under /demo/").toEqual([])
	expect(snapshotsRead(requests)).toEqual([DEMO_SNAPSHOT])
})

test("hosted: the navigation offers only the MVP's seven pages and Settings", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 })
	await openHosted(page, "/net-worth/")
	const nav = page.getByRole("navigation", { name: "Pages" })
	await expect(nav.getByRole("link", { name: "Plan", exact: true })).toBeVisible()
	await expect(nav.getByRole("button", { name: "Settings" })).toBeVisible()
	for (const name of ["Compare plans", "Reports", "Optimize", "Records"])
		await expect(nav.getByText(name), name).toHaveCount(0)
})
