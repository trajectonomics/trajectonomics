import { expect, type Page } from "@playwright/test"
import { open, PLAN, watchEdits } from "./milestone-form-scratch"
import { SLOW } from "./shared-interest"

/** Adds an age Milestone: the plan first, then the household, and the form reads its age back. Then deletes it. */
export async function addAgeMilestone(page: Page): Promise<void> {
	await page.setViewportSize({ width: 360, height: 800 })
	await open(page)
	await page.getByRole("button", { name: "New milestone", exact: true }).click()
	const dialog = page.getByRole("dialog")
	await dialog.getByLabel("Name", { exact: true }).fill("Retire early")
	await dialog.getByLabel("What it waits for", { exact: true }).selectOption("age")
	await dialog.getByLabel("Whose age", { exact: true }).selectOption({ label: "You" })
	await dialog.getByLabel("Age", { exact: true }).fill("55")
	const sent = watchEdits(page)
	await dialog.getByRole("button", { name: "Save", exact: true }).click()
	await expect(dialog).toBeHidden({ timeout: SLOW })
	expect(sent.map((edit) => (edit as { kind: string }).kind)).toEqual([
		"apply-plan",
		"set-household",
	])
	expect(sent[1]).toMatchObject({
		kind: "set-household",
		name: PLAN,
		household: {
			anchors: expect.arrayContaining([
				{ path: "milestones.retire-early.criteria.age.on", person: "me", age: 55 },
			]),
		},
	})
	await page.getByRole("button", { name: "Edit Retire early", exact: true }).first().click()
	await expect(dialog.getByLabel("Age", { exact: true })).toHaveValue("55")
	await expect(dialog.getByLabel("Date", { exact: true })).toHaveCount(0)
	await dialog.getByRole("button", { name: "Close the drawer" }).click()
	await page.getByRole("button", { name: "Delete Retire early", exact: true }).first().click()
	await expect(page.getByText("Delete Retire early from this plan?")).toBeVisible()
	await page.getByRole("button", { name: "Delete Retire early", exact: true }).last().click()
	await expect(page.getByRole("button", { name: "Edit Retire early", exact: true })).toHaveCount(
		0,
		{ timeout: SLOW },
	)
}
