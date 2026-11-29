import type { Page } from "@playwright/test"
import { SCRATCH_ORIGIN } from "./base-url"
import { chooseBeforeLoad, settle } from "./demo"

/** The scratch plan these checks write: a fork of the Demo's separate plan, so no other check reads it. */
export const PLAN = "milestone-form-360"

/** Opens the Milestones page of the scratch plan, with the fictional ledger's figures loaded. */
export async function open(page: Page): Promise<void> {
	await chooseBeforeLoad(page, { theme: "light" })
	await page.goto(`${SCRATCH_ORIGIN}/milestones/?scenario=${PLAN}`)
	await settle(page, "light")
}

/** The bodies every Edit this page posts carries, in order, as the page sent them. */
export function watchEdits(page: Page): unknown[] {
	const sent: unknown[] = []
	page.on("request", (request) => {
		if (request.method() === "POST" && request.url().includes("/edit")) {
			sent.push(request.postDataJSON())
		}
	})
	return sent
}
