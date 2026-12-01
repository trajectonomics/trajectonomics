// A save-setup refused after a real write says `resumable: true` only when its re-read is exactly what it left, and
// re-sending the answers under the re-read's hashes brings the full household back (web ADR 0053, issue #1148).
import { afterAll, describe, expect, test } from "bun:test"
import { scenarioList } from "../src/lib/contract"
import { coupleBody } from "../src/lib/edit/setup-couple-fixtures.test-support"
import { taxedBody } from "../src/lib/edit/setup-tax-fixtures.test-support"
import { setupAnswersOf } from "../src/lib/view/start/answers"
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
import {
	openRefusingApplyLedger,
	openRefusingDryLedger,
	openRefusingRealHouseholdLedger,
	openRefusingRealTaxLedger,
	openWrittenThenRefusedLedger,
} from "./setup-retry.test-support"
import {
	openNotesBeforeTaxLedger,
	openWrittenBeforeTaxLedger,
} from "./setup-retry-tax.test-support"

/** The plans `scenario list --json` states on the current ledger. */
async function plans() {
	return scenarioList.parse(JSON.parse(await traj(["scenario", "list", "--json"]))).scenarios
}

/** The holder's life expectancy in a plan. */
function holderLife(plan: ReturnType<typeof planOf>): number | undefined {
	return plan.household?.people.find((person) => person.id === "me")?.lifeExpectancy
}

/** One income Flow's amount in a plan. */
function incomeAmount(plan: ReturnType<typeof planOf>, id: string): string | undefined {
	return plan.document.flows.find((flow) => flow.id === id)?.amount
}

afterAll(disposeLedgers)

describe("a save-setup refused after a real write", () => {
	// Mutation: record the dry apply's answer too, and the dry content hash no longer matches the re-read.
	test(
		"an update refused at the plan apply says resumable: true, and its retry keeps the full household",
		async () => {
			const editor = await openRefusingApplyLedger()
			const first = await save(editor, coupleBody({ accountOwners: [] }))
			if (!first.ok) throw new Error(first.error.message)
			const base = coupleBody({
				accountOwners: [],
				stopAge: 60,
				expect: hashesOf(planOf(first)),
			})
			// A document change, so the dry apply states a content hash the plan does not yet hold.
			const sent = {
				...base,
				incomes: base.incomes.map((row, index) =>
					index === 0 ? { ...row, amount: "31000" } : row,
				),
			}
			await flag("fail-apply")
			const refused: Answer = await save(editor, sent)
			expect(refused.ok).toBe(false)
			if (refused.ok) throw new Error("the update ran")
			expect(refused.resumable).toBe(true)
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

	// Mutation: record the dry run's full household, and a create refused before its own household is no longer resumable.
	test(
		"a create refused at its real household, after the dry run, says resumable: true",
		async () => {
			const editor = await openRefusingRealHouseholdLedger()
			await flag("fail-household")
			const refused = await save(editor, coupleBody({ accountOwners: [] }))
			expect(refused.ok).toBe(false)
			if (refused.ok) throw new Error("the create ran")
			expect(refused.error.code).toBe("database_busy")
			expect(refused.resumable).toBe(true)
			expect(planOf(refused).household).toBeNull()
		},
		SLOW_MS,
	)

	// Mutation: record the tax dry run's content hash, and a create refused at its real tax is no longer resumable.
	test(
		"a create refused at its real tax, after the tax dry run, says resumable: true",
		async () => {
			const editor = await openRefusingRealTaxLedger()
			await flag("fail-tax")
			const refused = await save(editor, taxedBody())
			expect(refused.ok).toBe(false)
			if (refused.ok) throw new Error("the create ran")
			expect(refused.error.code).toBe("database_busy")
			expect(refused.resumable).toBe(true)
		},
		SLOW_MS,
	)

	// Mutation: say `resumable: true` for any refused save-setup, and a refusal before any write is retried as if it wrote.
	test(
		"a create refused at its dry apply says resumable: false, and writes nothing",
		async () => {
			const editor = await openRefusingDryLedger()
			await flag("fail-dry")
			const refused = await save(editor, coupleBody({ accountOwners: [] }))
			expect(refused.ok).toBe(false)
			if (refused.ok) throw new Error("the create ran")
			expect(refused.error.code).toBe("database_busy")
			expect(refused.resumable).toBe(false)
			expect(await plans()).toEqual([])
		},
		SLOW_MS,
	)
})

describe("a save refused after another process wrote", () => {
	// Mutation: compare the re-read's hashes alone, and this retry resends the old answers over the other writer's 99.
	test(
		"an apply refused after another household write says resumable: false, and the retry keeps 99",
		async () => {
			const editor = await openWrittenThenRefusedLedger()
			const first = await save(editor, coupleBody({ accountOwners: [] }))
			if (!first.ok) throw new Error(first.error.message)
			const sent = coupleBody({ accountOwners: [], expect: hashesOf(planOf(first)) })
			await flag("write-then-fail-apply")
			const refused = await save(editor, sent)
			expect(refused.ok).toBe(false)
			if (refused.ok) throw new Error("the update ran")
			expect(refused.error.code).toBe("database_busy")
			expect(refused.resumable).toBe(false)
			const other = planOf(refused)
			expect(holderLife(other)).toBe(99)
			if (refused.snapshot === undefined) throw new Error("the answer carries no Snapshot")
			const retried = await save(editor, setupAnswersOf(refused.snapshot))
			expect(retried.ok).toBe(true)
			expect(holderLife(await show())).toBe(99)
		},
		SLOW_MS,
	)

	// Mutation: drop the version chain and compare the re-read's hashes alone. Another writer's apply moves the
	// version, this save's household write absorbs its 99,000.00, and the retry writes 30,000.00 back over it.
	test(
		"a taxed update interleaved before its household says resumable: false, and the retry keeps 99,000.00",
		async () => {
			const editor = await openWrittenBeforeTaxLedger()
			const first = await save(editor, taxedBody({ accountOwners: [] }))
			if (!first.ok) throw new Error(first.error.message)
			const sent = taxedBody({ accountOwners: [], expect: hashesOf(planOf(first)) })
			await flag("written-then-tax")
			await flag("busy-tax")
			const refused = await save(editor, sent)
			expect(refused.ok).toBe(false)
			if (refused.ok) throw new Error("the update ran")
			expect(refused.error.code).toBe("database_busy")
			// No base is kept, so the retry reads the stored 99,000.00 rather than the answers this save sent.
			expect(refused.resumable).toBe(false)
			expect(incomeAmount(planOf(refused), "in-1")).toBe("99000.00")
			if (refused.snapshot === undefined) throw new Error("the answer carries no Snapshot")
			const retried = await save(editor, setupAnswersOf(refused.snapshot))
			expect(retried.ok).toBe(true)
			expect(incomeAmount(await show(), "in-1")).toBe("99000.00")
		},
		SLOW_MS,
	)

	// Mutation: drop the version comparison and read the hashes alone. The notes move only the version, so this
	// answer says resumable: true for a plan another writer touched.
	test(
		"a version-only change before the refusal says resumable: false",
		async () => {
			const editor = await openNotesBeforeTaxLedger()
			const first = await save(editor, taxedBody({ accountOwners: [] }))
			if (!first.ok) throw new Error(first.error.message)
			const sent = taxedBody({ accountOwners: [], expect: hashesOf(planOf(first)) })
			await flag("busy-tax")
			const refused = await save(editor, sent)
			expect(refused.ok).toBe(false)
			if (refused.ok) throw new Error("the update ran")
			expect(refused.error.code).toBe("database_busy")
			expect(refused.resumable).toBe(false)
		},
		SLOW_MS,
	)
})
