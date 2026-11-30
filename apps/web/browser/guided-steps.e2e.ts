import { expect, test } from "@playwright/test"
import { BASE_URL, SCRATCH_ORIGIN } from "./base-url"
import { chooseBeforeLoad, SCREENSHOTS, settle } from "./demo"
import { fillHolder, readEmptyLedger } from "./guided-plan"
import { skipMaskingCheck } from "./masking"

// The guided plan's keyboard behaviour under the one-plan MVP (web ADR 0031, 0049): a step announces itself, the
// New plan drawer is gone, and Hide amounts masks every figure the money step holds.
const SHOTS = process.env["TRAJ_WEB_GUIDED_SHOTS"] ?? `${SCREENSHOTS}/guided`

test("the step heading takes focus after Next and Back", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await readEmptyLedger(page)
	await page.goto(`${BASE_URL}/plans/new/?demo=1`)
	await fillHolder(page)
	await page.getByRole("button", { name: "Next" }).click()
	await expect(page.getByRole("heading", { name: "Your money" })).toBeFocused()
	await page.getByRole("button", { name: "Back" }).click()
	await expect(page.getByRole("heading", { name: "You and your household" })).toBeFocused()
})

test("there is no New plan control, and guided setup is reached only while no plan exists", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await page.goto(`${SCRATCH_ORIGIN}/plans/`)
	await expect(page.getByRole("button", { name: /^Plan: .+\. Change plan$/ })).toHaveCount(0)
	await expect(page.getByRole("menuitem", { name: "New plan" })).toHaveCount(0)

	await readEmptyLedger(page)
	await page.goto(`${SCRATCH_ORIGIN}/plans/new/`)
	const name = page.getByLabel("Name").first()
	await name.fill("Mali")
	await expect(name).toHaveValue("Mali")
})

test("the money step at 360px shows each amount behind a mask when Hide amounts is on", async ({
	page,
}) => {
	skipMaskingCheck()
	await page.setViewportSize({ width: 360, height: 800 })
	await chooseBeforeLoad(page, { theme: "light", hideAmounts: false })
	await readEmptyLedger(page)
	await page.goto(`${BASE_URL}/plans/new/?demo=1`)
	await settle(page, "light")
	await fillHolder(page)
	await page.getByRole("button", { name: "Next" }).click()
	await expect(page.getByRole("heading", { name: "Your money" })).toBeVisible()
	await page.screenshot({
		path: `${SHOTS}/hide-amounts/360/money-amounts-off.png`,
		fullPage: true,
	})
	// The switch is a stored preference while the feature is on: the next load reads it.
	await chooseBeforeLoad(page, { theme: "light", hideAmounts: true })
	await page.reload()
	await settle(page, "light")
	await fillHolder(page)
	await page.getByRole("button", { name: "Next" }).click()
	await expect(page.getByRole("heading", { name: "Your money" })).toBeVisible()
	await expect(page.locator('input[placeholder="•••••"]').first()).toBeVisible()
	await expect(page.getByText("•••••").first()).toBeVisible()
	await page.screenshot({
		path: `${SHOTS}/hide-amounts/360/money-amounts-on.png`,
		fullPage: true,
	})
})
