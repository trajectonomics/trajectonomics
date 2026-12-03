// The whole save-setup read-back against the real openretire (design E): a body saves, `scenario show` states it, and
// `setupAnswersOf` gives the same body back with the plan's hashes, so a later save restates every answer.
import { afterAll, describe, expect, test } from "bun:test"
import { coupleBody } from "../src/lib/edit/setup-couple-fixtures.test-support"
import { setupEditSchema } from "../src/lib/edit/setup-edit"
import { setupAnswersOf } from "../src/lib/view/start/answers"
import { SLOW_MS } from "./edit-fixture.test-support"
import type { Editor } from "./serve-edit"
import {
	disposeLedgers,
	hashesOf,
	openLedger,
	planOf,
	save,
	show,
} from "./setup-ledger.test-support"

/** The couple's answers with the document's decimal amounts, which the CLI states back the same way. */
const COUPLE = coupleBody({
	accountOwners: [],
	incomes: [
		{
			id: "in-1",
			label: "Salary",
			amount: "30000.00",
			frequency: "monthly",
			earned: true,
			owner: "me",
		},
		{
			id: "in-4",
			label: "Bonus",
			amount: "60000.00",
			frequency: "annual",
			earned: false,
			owner: "partner",
		},
	],
	costs: [
		{
			id: "out-2",
			label: "Costs for Mai",
			amount: "8000.00",
			frequency: "monthly",
			owner: "shared",
			until: { person: "dep-1", age: 22 },
		},
		{
			id: "out-3",
			label: "Food",
			amount: "6000.00",
			frequency: "monthly",
			owner: "partner",
			until: { person: "dep-1", at: "lifeEnd" },
		},
	],
})

/** A new ledger's Snapshot, read by its editor. */
async function opened(editor: Editor) {
	const run = await editor.refresh()
	if (!run.ok) throw new Error(run.error.message)
	return run.snapshot
}

afterAll(disposeLedgers)

describe("the save-setup round trip", () => {
	test(
		"a couple's body saves, shows and reads back as the same body, and an unchanged re-save keeps its hashes",
		async () => {
			const editor = await openLedger()
			const created = await save(editor, COUPLE)
			if (!created.ok) throw new Error(created.error.message)
			const plan = planOf(created)
			const read = setupAnswersOf(created.snapshot)
			expect(read.expect).toEqual(hashesOf(plan))
			expect(read).toEqual({ ...COUPLE, expect: hashesOf(plan) })

			const again = await save(editor, setupEditSchema.parse(read))
			if (!again.ok) throw new Error(again.error.message)
			expect(hashesOf(planOf(again))).toEqual(hashesOf(plan))
			expect(setupAnswersOf(again.snapshot)).toEqual(read)
		},
		SLOW_MS,
	)

	test(
		"the read-back is what scenario show states: IDs, names, genders, born, life expectancy, work, relations and the pot",
		async () => {
			const editor = await openLedger()
			await save(editor, COUPLE)
			const shown = await show()
			expect(shown.main).toBe(true)
			expect(shown.household?.people).toEqual([
				{
					id: "me",
					displayLabel: "Ploy",
					role: "holder",
					born: "2003-06",
					lifeExpectancy: 90,
					gender: "woman",
					work: "teacher",
				},
				{
					id: "dep-1",
					displayLabel: "Mai",
					role: "dependent",
					relation: "child",
					born: "2021-06",
					lifeExpectancy: 90,
				},
				{
					id: "partner",
					displayLabel: "Ton",
					role: "partner",
					born: "2002-03",
					lifeExpectancy: 85,
					gender: "man",
					work: "tech",
				},
			])
			expect(shown.household?.pot).toEqual([
				{ person: "me", amount: "15000", frequency: "monthly" },
				{ person: "partner", amount: "14000", frequency: "monthly" },
			])
		},
		SLOW_MS,
	)

	test(
		"an empty ledger's defaults save, and the household is the version 3 the gate reads",
		async () => {
			const editor = await openLedger()
			const defaults = setupAnswersOf(await opened(editor))
			expect(defaults.expect).toEqual({ contentHash: null, householdHash: null })
			const created = await save(editor, setupEditSchema.parse(defaults))
			if (!created.ok) throw new Error(created.error.message)
			const plan = planOf(created)
			expect(setupAnswersOf(created.snapshot)).toEqual({
				...defaults,
				expect: hashesOf(plan),
			})
			expect((await show()).household).toMatchObject({
				schemaVersion: 3,
				people: [{ id: "me", born: "2003-06", lifeExpectancy: 90 }],
			})
		},
		SLOW_MS,
	)
})
