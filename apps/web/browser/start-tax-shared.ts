import { expect, type Page } from "@playwright/test"

type Scenario = {
	readonly document: { readonly flows: { id: string; displayLabel?: string }[] }
	readonly household: { readonly owners: { path: string; person: string }[] }
}

/** The parts of the Snapshot this check rewrites. */
interface SharedSnapshot {
	readonly reads: {
		readonly documents: Record<string, { readonly data: { readonly scenario: Scenario } }>
	}
}

/** Renames the holder's pay to a row with no default kind, and makes it the couple's. */
function shareFirstPay({ document, household }: Scenario): void {
	for (const flow of document.flows.filter((one) => one.id === "in-1")) flow.displayLabel = "Rent"
	for (const owner of household.owners.filter((one) => one.path === "flows.in-1")) {
		owner.person = "shared"
	}
}

/**
 * A shared income nobody chose a kind for, filed separately: Next focuses the first card's Change control, and a kind
 * picked on the partner's card returns focus to that card. The Snapshot is answered with the holder's pay shared, and
 * nothing is saved; the reload at the end reads the ledger's own again.
 */
export async function sharedMissingKindAt360(page: Page): Promise<void> {
	await page.route("**/snapshot.json", async (route) => {
		const response = await route.fetch()
		const snapshot = (await response.json()) as SharedSnapshot
		for (const read of Object.values(snapshot.reads.documents)) shareFirstPay(read.data.scenario)
		await route.fulfill({ response, json: snapshot })
	})
	await page.reload()
	await page.getByRole("button", { name: "Married", exact: true }).click()
	await page.getByRole("button", { name: /^Separately/ }).click()
	const mine = page.locator("#tax-change-me-in-1")
	const theirs = page.locator("#tax-change-partner-in-1")
	// Keys, not the pointer, so the control the page focuses must show its ring.
	await page.getByRole("button", { name: "Next: when you stop" }).press("Enter")
	await expect(mine).toBeFocused()
	await expect(mine).toHaveCSS("outline-style", "solid")
	await expect(page.locator("#tax-kind-me-in-1-problem")).toBeInViewport()
	await page
		.locator('[data-tax-return="partner"]')
		.getByRole("group", { name: "Rent tax kind" })
		.getByRole("button", { name: "Salary and wages · 40(1)" })
		.press("Enter")
	await expect(theirs).toBeFocused()
	await expect(theirs).toHaveCSS("outline-style", "solid")
	await page.unroute("**/snapshot.json")
	await page.reload()
}
