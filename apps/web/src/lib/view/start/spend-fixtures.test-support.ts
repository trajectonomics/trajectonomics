/** A Snapshot whose "My plan" holds a setup body's cost Flows and its household, for the Spending tests. */
import type { SetupEdit } from "../../edit/setup-edit"
import { setupHousehold } from "../../edit/setup-household"
import { planLedger } from "./route-fixtures.test-support"

/** The ledger a setup body states: its cost Flows, and the household its people and anchors make. */
export function setupFixtures(body: SetupEdit, taxed = false) {
	return planLedger({
		parts: {
			household: setupHousehold(body),
			flows: body.costs.map((cost) => ({
				id: cost.id,
				kind: "expense" as const,
				displayLabel: cost.label,
				amount: cost.amount,
				frequency: cost.frequency,
				start: body.asOf,
			})),
			...(taxed ? { taxed: true } : {}),
		},
	})
}
