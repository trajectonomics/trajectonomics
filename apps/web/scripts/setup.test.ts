// The setup's save-setup against the real traj: a create, an unchanged re-save, a stale one, the tax and its
// removal, a partner added, and a CLI plan refused (web ADR 0053, design I and H §4).
import { afterAll, describe, expect, test } from "bun:test"
import { coupleBody } from "../src/lib/edit/setup-couple-fixtures.test-support"
import { setupBody } from "../src/lib/edit/setup-fixtures.test-support"
import {
	COUPLE_TAX,
	taxedBody,
	taxedCoupleBody,
} from "../src/lib/edit/setup-tax-fixtures.test-support"
import { SLOW_MS } from "./edit-fixture.test-support"
import type { Editor } from "./serve-edit"
import {
	type Answer,
	AS_OF,
	disposeLedgers,
	type Hashes,
	hashesOf,
	openLedger,
	PLAN,
	planOf,
	save,
	show,
	traj,
} from "./setup-ledger.test-support"
import { stopDate } from "./setup-retry.test-support"

/** The couple's answers on a fresh ledger: no Account owners, because it holds no Account. */
const couple = (overrides: Record<string, unknown> = {}) =>
	coupleBody({ accountOwners: [], ...overrides })

afterAll(disposeLedgers)

describe("a couple's setup", () => {
	let editor: Editor
	let hashes: Hashes

	test(
		"a create on an empty ledger writes the plan, its household, and the main mark",
		async () => {
			editor = await openLedger()
			hashes = hashesOf(planOf(await save(editor, couple())))
			const shown = await show()
			expect(shown.main).toBe(true)
			expect(shown.household?.married).toBe(true)
			expect(shown.household?.owners).toEqual([
				{ path: "flows.in-1", person: "me" },
				{ path: "flows.in-4", person: "partner" },
				{ path: "flows.out-2", person: "shared" },
				{ path: "flows.out-3", person: "partner" },
			])
			expect(shown.household?.anchors).toEqual([
				{ path: "milestones.stop-work.criteria.age.on", person: "me", age: 55 },
				{ path: "flows.out-2.end", person: "dep-1", age: 22 },
				{ path: "flows.out-3.end", person: "dep-1", at: "lifeEnd" },
			])
			expect(stopDate(shown)).toBe("2058-06-30")
		},
		SLOW_MS,
	)

	test(
		"an unchanged re-save ends with the same contentHash and householdHash",
		async () => {
			const again: Answer = await save(editor, couple({ expect: hashes }))
			expect(again.ok).toBe(true)
			expect(hashesOf(planOf(again))).toEqual(hashes)
		},
		SLOW_MS,
	)

	test(
		"a terminal change to the household refuses a save with stale hashes, and is kept",
		async () => {
			const household = (await show()).household
			if (household === null) throw new Error("the plan has no household")
			const people = household.people.map((person, index) =>
				index === 0 ? { ...person, displayLabel: "Ploy (terminal)" } : person,
			)
			await traj(
				["scenario", "household", PLAN, "--file", "-", "--json"],
				JSON.stringify({ ...household, people }),
			)
			const refused = await save(editor, couple({ expect: hashes }))
			expect(refused.ok).toBe(false)
			if (!refused.ok) expect(refused.error.code).toBe("scenario_changed")
			expect((await show()).household?.people[0]?.displayLabel).toBe("Ploy (terminal)")
		},
		SLOW_MS,
	)

	test(
		"a taxed couple reads married_separate, and its re-save keeps the contentHash",
		async () => {
			const run = await editor.refresh()
			if (!run.ok) throw new Error(run.error.message)
			const read = run.snapshot.reads.documents[PLAN]
			if (read?.ok !== true) throw new Error(`the Snapshot holds no ${PLAN} read`)
			const taxed = await save(
				editor,
				taxedCoupleBody({ accountOwners: [], expect: hashesOf(read.data.scenario) }),
			)
			const plan = planOf(taxed)
			expect(plan.taxed).toBe(true)
			expect(plan.tax?.filingStatus).toBe("married_separate")
			const again = await save(
				editor,
				taxedCoupleBody({ accountOwners: [], expect: hashesOf(plan) }),
			)
			expect(hashesOf(planOf(again))).toEqual(hashesOf(plan))
		},
		SLOW_MS,
	)
})

describe("income removed", () => {
	test(
		"a re-save with all income removed writes no tax, and the plan is untaxed",
		async () => {
			const editor = await openLedger()
			const taxed = await save(editor, taxedBody())
			expect(planOf(taxed).taxed).toBe(true)
			const bare = await save(
				editor,
				taxedBody({ incomes: [], tax: null, expect: hashesOf(planOf(taxed)) }),
			)
			expect(planOf(bare).taxed).toBe(false)
			expect(planOf(bare).tax ?? null).toBeNull()
		},
		SLOW_MS,
	)
})

describe("a partner added", () => {
	test(
		"a re-save that adds a partner re-derives the filing status",
		async () => {
			const editor = await openLedger()
			const single = await save(editor, taxedBody())
			expect(planOf(single).tax?.filingStatus).toBe("single")
			const both = await save(
				editor,
				coupleBody({
					tax: COUPLE_TAX,
					accountOwners: [],
					married: undefined,
					expect: hashesOf(planOf(single)),
				}),
			)
			expect(planOf(both).tax?.filingStatus).toBe("married_separate")
		},
		SLOW_MS,
	)
})

describe("a CLI plan", () => {
	test(
		"a save whose ledger's main plan is a CLI plan is refused setup_not_setup_plan",
		async () => {
			const editor = await openLedger()
			await traj(["scenario", "apply", "cli", "--template", "--as-of", AS_OF, "--json"])
			await traj(["scenario", "main", "cli", "--json"])
			const run = await editor.refresh()
			if (!run.ok) throw new Error(run.error.message)
			const refused = await save(editor, setupBody())
			expect(refused.ok).toBe(false)
			if (!refused.ok) expect(refused.error.code).toBe("setup_not_setup_plan")
		},
		SLOW_MS,
	)

	test(
		"a save that names any plan but My plan is refused, and writes nothing",
		async () => {
			const editor = await openLedger()
			const refused = await save(editor, { ...setupBody(), plan: "Other" })
			expect(refused.ok).toBe(false)
			if (!refused.ok) expect(refused.error.code).toBe("setup_not_setup_plan")
			expect(await traj(["scenario", "list", "--json"])).not.toContain("Other")
		},
		SLOW_MS,
	)
})
