// The setup gate on a plan a refused save left before `scenario main` ran (design I): the setup stays reachable,
// and a plan a CLI user made under the same name is never taken.
import { describe, expect, test } from "bun:test"
import { startAccess, startRedirect, startRoute } from "./route"
import { flow, type PlanParts, planLedger, setupHousehold } from "./route-fixtures.test-support"

describe("a plan a refused save left before it was made main", () => {
	/** "My plan" as the only plan, not main unless said, with the parts given. */
	function lone(parts: PlanParts, main = false) {
		const base = planLedger({ parts })
		const list = base.reads.scenarios
		if (!list.ok) throw new Error("the fixture's ledger is missing")
		list.data.scenarios = list.data.scenarios.map((row) => ({ ...row, main }))
		return base
	}
	const refusedFirst = () => lone({ household: null })
	const refusedLater = () => lone({ flows: [flow("in-1", "income")] })

	test("keeps the setup reachable after a refused first save, resuming at You", () => {
		expect(startAccess(refusedFirst(), true)).toBe("setup")
		expect(startRoute(refusedFirst())).toBe("/start/you/")
		expect(
			startRedirect({ snapshot: refusedFirst(), path: "/", editable: true, resumeSeen: false }),
		).toBe("/start/you/")
	})

	test("keeps the setup reachable after a later save refused before main, its household version 3", () => {
		expect(startAccess(refusedLater(), true)).toBe("setup")
		expect(startRoute(refusedLater())).toBe("/start/you/")
	})

	test("never takes a plan a CLI user made under that name", () => {
		// Made from the template: Flows, and no household at all.
		const cli = lone({ household: null, flows: [flow("salary", "income")] })
		expect(startAccess(cli, true)).toBe("blocked")
		expect(startRoute(cli)).toBe("/")
		// A hand-written household is version 1 or 2 unless its author opts into version 3.
		const older = lone({ household: { ...setupHousehold({ work: null }), schemaVersion: 2 } })
		expect(startAccess(older, true)).toBe("blocked")
		// Main already: the setup plan rule, not this one, decides.
		expect(startAccess(lone({ household: null }, true), true)).toBe("blocked")
	})
})
