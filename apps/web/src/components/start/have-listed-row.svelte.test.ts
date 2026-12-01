import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import HaveListedRow from "./HaveListedRow.svelte"

/** The value line a listed Account draws, from the amount the CLI states. */
function valueLine(side: "have" | "owe", amount: string): string {
	const row = { id: "a-1", name: "Account", side, amount, owner: "me" as const }
	return render(HaveListedRow, {
		props: {
			row,
			hasPartner: false,
			holderName: "Ton",
			partnerName: "",
			refusal: null,
			editable: true,
			onOwner: () => {},
		},
	}).body
}

describe("a listed Account's value line", () => {
	// Choosing the words by the Account's side alone says "Still owed" for an overpaid loan.
	test.each([
		["have", "200.00", "Worth today ฿200.00"],
		["have", "-200.00", "Overdrawn ฿200.00"],
		["owe", "-200.00", "Still owed ฿200.00"],
		["owe", "200.00", "Overpaid ฿200.00"],
	] as const)("of an Account that is %s at %s reads %s", (side, amount, line) => {
		const body = valueLine(side, amount)
		expect(body).toContain(`>${line}</p>`)
		expect(body).not.toContain("-200")
	})
})
