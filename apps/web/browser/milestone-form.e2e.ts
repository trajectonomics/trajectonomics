import { test } from "@playwright/test"
import { addAgeMilestone } from "./milestone-form-age"
import { addDateMilestone } from "./milestone-form-date"

// The Milestone form on the scratch ledger (web ADR 0033, #938): a date Milestone is added from the Milestones page and
// its date edited, and an age Milestone writes the plan and then the household, reads its age back, and is deleted. The
// Plan page's Milestones tab offers the same controls. The checks write the plan `milestone-form-360`, their own fork.

// The server runs one Edit at a time, and a save is two Edits for an age, so the checks take turns.
test.describe.configure({ mode: "serial", timeout: 600_000 })

test("a date milestone is added from the Milestones page, edited, and offered on the Plan's tab", async ({
	page,
}) => {
	await addDateMilestone(page)
})

test("an age milestone writes the plan and the household, reads its age back, and is deleted", async ({
	page,
}) => {
	await addAgeMilestone(page)
})
