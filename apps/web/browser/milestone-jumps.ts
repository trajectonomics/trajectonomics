import { expect, type Page } from "@playwright/test"

// The two helpers the Milestone jumps check needs before it opens a page: a changed Demo snapshot and a rule
// that the page never grows wider than the window that holds it.

interface MilestoneRow {
	id: string
	date: string
}
interface Table {
	name: string
	rows: MilestoneRow[]
}
interface Named {
	id: string
	displayLabel: string
}
type Snapshot = {
	reads: {
		projections: { base: { data: { tables: Table[] } } }
		documents: { base: { data: { scenario: { document: { milestones: Named[] } } } } }
	}
}

/** Serves the Demo snapshot with one change made to it. */
export async function serveChanged(
	page: Page,
	change: (snapshot: Snapshot) => void,
): Promise<void> {
	await page.route("**/demo/snapshot.json", async (route) => {
		const response = await route.fetch()
		const snapshot = (await response.json()) as Snapshot
		change(snapshot)
		await route.fulfill({ response, json: snapshot })
	})
}

/** The page never grows wider than the window that holds it. */
export async function fits(page: Page): Promise<void> {
	const widths = await page.evaluate(() => ({
		scroll: document.documentElement.scrollWidth,
		client: document.documentElement.clientWidth,
	}))
	expect(widths.scroll).toBeLessThanOrEqual(widths.client)
}
