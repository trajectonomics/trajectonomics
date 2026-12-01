// A save-setup refused after its stripped household write says `wrote: true`, and the answers it sent, re-sent under
// the re-read's hashes, bring the full household back (web ADR 0053, issue #1148).
import { afterAll, describe, expect, test } from "bun:test"
import { scenarioList } from "../src/lib/contract"
import { coupleBody } from "../src/lib/edit/setup-couple-fixtures.test-support"
import { SLOW_MS } from "./edit-fixture.test-support"
import {
	type Answer,
	disposeLedgers,
	flag,
	hashesOf,
	planOf,
	save,
	show,
	traj,
} from "./setup-ledger.test-support"
import { openRefusingApplyLedger, openRefusingDryLedger } from "./setup-retry.test-support"

/** The plans `scenario list --json` states on the current ledger. */
async function plans() {
	return scenarioList.parse(JSON.parse(await traj(["scenario", "list", "--json"]))).scenarios
}

afterAll(disposeLedgers)

describe("a save-setup refused after a real write", () => {
	// Mutation: stop tracking the real writes, and the answer says nothing was written before the refusal.
	test(
		"an update refused at the plan apply says wrote: true, and its retry keeps the full household",
		async () => {
			const editor = await openRefusingApplyLedger()
			const first = await save(editor, coupleBody({ accountOwners: [] }))
			if (!first.ok) throw new Error(first.error.message)
			const sent = coupleBody({ accountOwners: [], stopAge: 60, expect: hashesOf(planOf(first)) })
			await flag("fail-apply")
			const refused: Answer = await save(editor, sent)
			expect(refused.ok).toBe(false)
			if (refused.ok) throw new Error("the update ran")
			expect(refused.wrote).toBe(true)
			const stripped = planOf(refused)
			expect(stripped.household?.anchors).toEqual([])
			expect(stripped.household?.owners).toEqual([])
			const retried = await save(editor, { ...sent, expect: hashesOf(stripped) })
			expect(retried.ok).toBe(true)
			const shown = await show()
			expect(shown.household?.anchors).toContainEqual({
				path: "milestones.stop-work.criteria.age.on",
				person: "me",
				age: 60,
			})
			expect(shown.household?.anchors.length).toBeGreaterThan(1)
			expect(shown.household?.owners?.length).toBeGreaterThan(0)
		},
		SLOW_MS,
	)

	// Mutation: say `wrote: true` for any refused save-setup, and a refusal before any write is retried as if it wrote.
	test(
		"a create refused at its dry apply says wrote: false, and writes nothing",
		async () => {
			const editor = await openRefusingDryLedger()
			await flag("fail-dry")
			const refused = await save(editor, coupleBody({ accountOwners: [] }))
			expect(refused.ok).toBe(false)
			if (refused.ok) throw new Error("the create ran")
			expect(refused.error.code).toBe("database_busy")
			expect(refused.wrote).toBe(false)
			expect(await plans()).toEqual([])
		},
		SLOW_MS,
	)
})
