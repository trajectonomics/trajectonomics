// The save-setup gate and a refusal's re-read, against the real traj: a create or an update refused at tax and
// retried from the answer's Snapshot, a step-You save with no `work`, a half-made plan that becomes main, and a
// terminal plan made after the read, and a guard read that fails (design I amendments 2, web ADR 0053).
import { afterAll, describe, expect, test } from "bun:test"
import { scenarioList } from "../src/lib/contract"
import { CHILD, setupBody } from "../src/lib/edit/setup-fixtures.test-support"
import { SINGLE_TAX, taxedBody } from "../src/lib/edit/setup-tax-fixtures.test-support"
import { setupHousehold } from "../src/lib/view/start/route-fixtures.test-support"
import { SLOW_MS } from "./edit-fixture.test-support"
import {
	AS_OF,
	disposeLedgers,
	hashesNow,
	hashesOf,
	openBusyListLedger,
	openLedger,
	openRacedLedger,
	PLAN,
	planOf,
	save,
	show,
	traj,
} from "./setup-ledger.test-support"

/** The holder without a job: step You asks no job, so its first save leaves no `work`. */
const NO_JOB = {
	id: "me",
	name: "Ploy",
	role: "holder",
	born: "2003-06",
	lifeExpectancy: 90,
	gender: "woman",
} as const

/** The single person's claims plus three parents, which a single Return cannot claim: the CLI refuses at `--parents`. */
const OVER_CLAIMS = {
	socialSecurity: "10500",
	children: "1",
	childrenAtHigherRate: "1",
	parents: "3",
}

/** The single person's answers with the claim the CLI refuses. */
const overClaimed = (overrides: Record<string, unknown> = {}) =>
	taxedBody({
		tax: { ...SINGLE_TAX, returns: [{ person: "me", claims: OVER_CLAIMS }] },
		...overrides,
	})

/** The plans the ledger holds, as `scenario list --json` states them. */
async function plans() {
	return scenarioList.parse(JSON.parse(await traj(["scenario", "list", "--json"]))).scenarios
}

afterAll(disposeLedgers)

describe("a save refused at tax", () => {
	test(
		"a create answers the plan it left, and the corrected retry makes it main and taxed",
		async () => {
			const editor = await openLedger()
			const refused = await save(editor, overClaimed())
			expect(refused.ok).toBe(false)
			if (refused.ok) throw new Error("the create ran")
			expect(refused.error.path).toBe("--tax")
			const left = planOf(refused)
			expect(left.main).not.toBe(true)
			expect(left.household?.schemaVersion).toBe(3)
			expect(left.household?.anchors.length).toBeGreaterThan(0)
			const retried = await save(editor, taxedBody({ expect: hashesOf(left) }))
			expect(planOf(retried).main).toBe(true)
			expect(planOf(retried).taxed).toBe(true)
		},
		SLOW_MS,
	)

	test(
		"an update answers the full household it left, and the corrected retry taxes it",
		async () => {
			const editor = await openLedger()
			const first = await save(editor, taxedBody())
			const refused = await save(editor, overClaimed({ expect: hashesOf(planOf(first)) }))
			expect(refused.ok).toBe(false)
			if (refused.ok) throw new Error("the update ran")
			const left = planOf(refused)
			expect(left.main).toBe(true)
			expect(left.household?.anchors.length).toBeGreaterThan(0)
			expect(left.taxed).not.toBe(true)
			const retried = await save(editor, taxedBody({ expect: hashesOf(left) }))
			expect(planOf(retried).taxed).toBe(true)
		},
		SLOW_MS,
	)
})

describe("the setup plan's own mark", () => {
	test(
		"a step-You save with no work, then the same save with its hashes, both run",
		async () => {
			const editor = await openLedger()
			const you = (overrides: Record<string, unknown> = {}) =>
				setupBody({
					people: [NO_JOB, CHILD],
					incomes: [],
					costs: [],
					stopAge: null,
					...overrides,
				})
			const first = await save(editor, you())
			const second = await save(editor, you({ expect: hashesOf(planOf(first)) }))
			expect(planOf(first).household?.people[0]?.work).toBeUndefined()
			expect(hashesOf(planOf(second))).toEqual(hashesOf(planOf(first)))
		},
		SLOW_MS,
	)

	test(
		"a half-made plan not main gets scenario main on its next save",
		async () => {
			const editor = await openLedger()
			await traj(["scenario", "apply", PLAN, "--template", "--as-of", AS_OF, "--json"])
			await traj(
				["scenario", "household", PLAN, "--file", "-", "--json"],
				JSON.stringify(setupHousehold({ work: null })),
			)
			const saved = await save(editor, setupBody({ expect: await hashesNow(editor) }))
			expect(planOf(saved).main).toBe(true)
			expect((await show()).main).toBe(true)
		},
		SLOW_MS,
	)
})

describe("a plan made since the read", () => {
	test(
		"a terminal plan made main after an empty read refuses the create, and keeps cli main",
		async () => {
			const editor = await openLedger()
			await traj(["scenario", "apply", "cli", "--template", "--as-of", AS_OF, "--json"])
			await traj(["scenario", "main", "cli", "--json"])
			const refused = await save(editor, setupBody())
			expect(refused.ok).toBe(false)
			if (refused.ok) throw new Error("the create ran")
			expect(refused.error.code).toBe("setup_not_setup_plan")
			expect(refused.snapshot).toBeUndefined()
			const stored = await plans()
			expect(stored.map((plan) => plan.name)).toEqual(["cli"])
			expect(stored[0]?.main).toBe(true)
		},
		SLOW_MS,
	)

	test(
		"a My plan made while the save runs is refused as a taken name, and is left as it was",
		async () => {
			const editor = await openRacedLedger()
			const refused = await save(editor, setupBody())
			expect(refused.ok).toBe(false)
			if (refused.ok) throw new Error("the create ran")
			expect(refused.error.code).toBe("scenario_name_taken")
			expect((await show()).household).toBeNull()
		},
		SLOW_MS,
	)

	test(
		"a guard read that fails answers its own error, not a refusal of the plan, and writes nothing",
		async () => {
			const editor = await openBusyListLedger()
			const refused = await save(editor, setupBody())
			expect(refused.ok).toBe(false)
			if (refused.ok) throw new Error("the create ran")
			expect(refused.error.code).toBe("database_busy")
			expect(await plans()).toEqual([])
		},
		SLOW_MS,
	)
})
