import { expect, type Page } from "@playwright/test"
import { SCRATCH_ORIGIN } from "./base-url"
import { settle } from "./demo"
import { open, PLAN, watchEdits } from "./milestone-form-scratch"
import { SLOW } from "./shared-interest"

/** Adds a date Milestone from the Milestones page, then edits its date and reads it back. */
export async function addDateMilestone(page: Page): Promise<void> {
	await page.setViewportSize({ width: 1280, height: 800 })
	await open(page)
	await page.getByRole("button", { name: "New milestone", exact: true }).click()
	const dialog = page.getByRole("dialog")
	await expect(dialog.getByRole("heading", { name: "Add a milestone" })).toBeVisible()
	await dialog.getByLabel("Name", { exact: true }).fill("College fund")
	await dialog.getByLabel("What it waits for", { exact: true }).selectOption("date")
	await dialog.getByLabel("Date", { exact: true }).fill("2032-06-01")
	const sent = watchEdits(page)
	await dialog.getByRole("button", { name: "Save", exact: true }).click()
	await expect(dialog).toBeHidden({ timeout: SLOW })
	expect(sent).toHaveLength(1)
	expect(sent[0]).toMatchObject({ kind: "apply-plan", name: PLAN })
	const added = (sent[0] as { document: { milestones: unknown[] } }).document.milestones.at(-1)
	expect(added).toMatchObject({
		id: "college-fund",
		displayLabel: "College fund",
		combine: "all",
		criteria: [{ id: "date", kind: "date", on: "2032-06-01" }],
	})
	await editDate(page, dialog, "2032-06-01", "2033-06-01")
	await page.goto(`${SCRATCH_ORIGIN}/projection/?items=milestones&scenario=${PLAN}`)
	await settle(page, "light")
	await expect(page.getByRole("button", { name: "New milestone", exact: true })).toBeVisible()
	await expect(
		page.getByRole("button", { name: "Edit College fund", exact: true }).first(),
	).toBeVisible({ timeout: SLOW })
	// The tab's New control opens the same drawer.
	await page.getByRole("button", { name: "New milestone", exact: true }).click()
	await expect(dialog.getByRole("heading", { name: "Add a milestone" })).toBeVisible()
	await dialog.getByRole("button", { name: "Close the drawer" }).click()
	await expect(dialog).toBeHidden()
}

/** Opens the edited Milestone, checks the date it was read with, moves it, and opens it again to read the move. */
async function editDate(
	page: Page,
	dialog: ReturnType<Page["getByRole"]>,
	from: string,
	to: string,
): Promise<void> {
	await page.getByRole("button", { name: "Edit College fund", exact: true }).first().click()
	await expect(dialog.getByLabel("Date", { exact: true })).toHaveValue(from)
	await dialog.getByLabel("Date", { exact: true }).fill(to)
	const sent = watchEdits(page)
	await dialog.getByRole("button", { name: "Save", exact: true }).click()
	await expect(dialog).toBeHidden({ timeout: SLOW })
	expect(sent).toHaveLength(1)
	await page.getByRole("button", { name: "Edit College fund", exact: true }).first().click()
	await expect(dialog.getByLabel("Date", { exact: true })).toHaveValue(to)
	await dialog.getByRole("button", { name: "Close the drawer" }).click()
	await expect(dialog).toBeHidden()
}
