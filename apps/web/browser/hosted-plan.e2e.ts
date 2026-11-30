import { expect, test } from "@playwright/test"
import { ONE_PLAN_MVP } from "../src/lib/view/mvp"
import { DEMO_SNAPSHOT, failures, logRequests, openHosted, snapshotsRead, strays } from "./hosted"

// The plan menu in the hosted Demo (web ADR 0028) is hidden under the one-plan MVP (ADR 0051): it used to sit
// outside `main`, so the fence covered it on its own, with "New plan" switched off. The pages still answer by URL.

for (const path of ["/net-worth/", "/reports/"]) {
	test(`hosted: the plan menu on ${path} picks a plan, and switches New plan off`, async ({
		page,
	}) => {
		test.skip(ONE_PLAN_MVP, "hidden in the one-plan MVP (web ADR 0051)")
		await page.setViewportSize({ width: 360, height: 800 })
		const requests = logRequests(page)
		await openHosted(page, path)
		await page.getByRole("button", { name: /^Plan: .+\. Change plan$/ }).click()
		const menu = page.getByRole("menu", { name: "Plans" })
		await expect(menu).toBeVisible()

		// "New plan" would open the drawer and its Make plan; the fence switches it off and says where the Edit lives.
		const newPlan = menu.getByRole("menuitem", { name: "New plan" })
		await expect(newPlan).toBeDisabled()
		await expect(newPlan).toHaveAttribute("title", /switched off in this demo/)

		// The plan choices are reads, so picking one still writes `?scenario=` and draws that plan.
		const pick = menu.getByRole("menuitemradio", { checked: false }).first()
		const name = ((await pick.textContent()) ?? "").trim()
		await pick.click()
		await expect(menu).toBeHidden()
		expect(new URL(page.url()).searchParams.get("scenario")).toBe(name)
		expect(strays(requests), "requests that are not a GET under /demo/ of this origin").toEqual([])
		expect(failures(requests), "responses with an error status under /demo/").toEqual([])
		expect(snapshotsRead(requests)).toEqual([DEMO_SNAPSHOT])
	})
}

for (const path of ["/net-worth/", "/reports/"]) {
	test(`hosted: ${path} has no plan menu`, async ({ page }) => {
		test.skip(!ONE_PLAN_MVP, "the MVP hides the plan switcher (web ADR 0051)")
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

test("hosted: the plan menu's keys skip the switched-off New plan and wrap", async ({ page }) => {
	test.skip(ONE_PLAN_MVP, "hidden in the one-plan MVP (web ADR 0051)")
	await page.setViewportSize({ width: 360, height: 800 })
	await openHosted(page, "/net-worth/")
	await page.getByRole("button", { name: /^Plan: .+\. Change plan$/ }).click()
	const menu = page.getByRole("menu", { name: "Plans" })
	const plans = menu.getByRole("menuitemradio")
	const allPlans = menu.getByRole("menuitem", { name: "All plans" })
	await page.keyboard.press("Home")
	await expect(plans.first()).toBeFocused()
	await page.keyboard.press("End")
	await expect(allPlans).toBeFocused()
	await page.keyboard.press("ArrowDown")
	await expect(plans.first()).toBeFocused()
	await page.keyboard.press("ArrowUp")
	await expect(allPlans).toBeFocused()
})

test("hosted: the navigation offers only the MVP's seven pages and Settings", async ({ page }) => {
	test.skip(!ONE_PLAN_MVP, "the full navigation is back when the flag is off (web ADR 0051)")
	await page.setViewportSize({ width: 360, height: 800 })
	await openHosted(page, "/net-worth/")
	await page.getByRole("button", { name: "Open the menu" }).click()
	const nav = page.getByRole("navigation", { name: "Pages" })
	await expect(nav.getByRole("link", { name: "Plan", exact: true })).toBeVisible()
	await expect(nav.getByRole("button", { name: "Settings" })).toBeVisible()
	for (const name of ["Compare plans", "Reports", "Optimize", "Records"])
		await expect(nav.getByText(name), name).toHaveCount(0)
})
