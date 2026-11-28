import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { insideDetails } from "../../lib/view/details.test-support"
import LedgerAbout from "./LedgerAbout.svelte"

describe("About the ledger", () => {
	const body = render(LedgerAbout).body

	test("keeps the moved explanations in one Details, titled for the ledger", () => {
		expect(body).toContain("<details")
		expect(body).toContain(">About the ledger</summary>")
		const inside = insideDetails(body)
		for (const words of [
			"These are the signs the ledger holds",
			"A header account takes no amount of its own",
			"The totals per currency should agree.",
			"The total is the CLI's own figure, not a sum of these rows.",
			"The filters only hide rows already loaded.",
		]) {
			expect(inside).toContain(words)
		}
	})
})
