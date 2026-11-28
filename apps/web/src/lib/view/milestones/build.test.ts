import { describe, expect, test } from "bun:test"
import { buildMilestone } from "./build"
import { emptyCriterion, emptyDraft, type MilestoneDraft } from "./draft"
import { CONTEXT, DOC, STOP_WORK_ENTRY } from "./plans.test-support"
import { draftOf } from "./read"

/** A draft with one condition of a kind, and a name. */
function one(
	kind: string,
	fields: Partial<ReturnType<typeof emptyCriterion>> = {},
): MilestoneDraft {
	return { ...emptyDraft(), name: "Ready", criteria: [{ ...emptyCriterion(), kind, ...fields }] }
}

describe("the Milestone a draft saves as", () => {
	test("a new Milestone takes its name's slug, trimmed, and writes combine all for one condition", () => {
		const result = buildMilestone(one("date", { date: "2030-01-01" }), CONTEXT)
		expect(result).toEqual({
			ok: true,
			milestone: {
				id: "ready",
				displayLabel: "Ready",
				combine: "all",
				criteria: [{ id: "date", kind: "date", on: "2030-01-01" }],
			},
			anchors: [],
			criterionIds: ["date"],
		})
		const named = { ...one("date", { date: "2030-01-01" }), name: "  Ready  again " }
		const slug = buildMilestone(named, { ...CONTEXT, otherIds: [...CONTEXT.otherIds, "ready"] })
		expect(slug.ok && slug.milestone.id).toBe("ready-again")
	})

	test("two conditions need the combine word, and an existing Milestone keeps its id while its conditions stay", () => {
		const draft = {
			...draftOf(DOC.milestones?.[0], CONTEXT.household),
			combine: "any",
		}
		const result = buildMilestone(draft, { ...CONTEXT, stored: DOC.milestones?.[0] })
		expect(result).toMatchObject({
			ok: true,
			milestone: { id: "retire", displayLabel: "Retire", combine: "any" },
			criterionIds: ["age", "after"],
		})
		expect(buildMilestone({ ...draft, combine: "" }, CONTEXT)).toMatchObject({
			ok: false,
			problems: { combine: "Choose whether all of these hold or any one." },
		})
	})

	test("an age condition writes the As-of with an anchor, and an existing one keeps its stored date", () => {
		const kept = { ...draftOf(STOP_WORK_ENTRY, CONTEXT.household), name: "Stop work" }
		const result = buildMilestone(kept, { ...CONTEXT, stored: STOP_WORK_ENTRY })
		expect(result).toMatchObject({
			ok: true,
			milestone: { criteria: [{ id: "age", kind: "date", on: "2026-10-31" }] },
			anchors: [{ path: "milestones.stop-work.criteria.age.on", person: "me", age: 60 }],
		})
		const fresh = buildMilestone(one("age", { person: "me", age: "55" }), CONTEXT)
		expect(fresh).toMatchObject({
			ok: true,
			milestone: { criteria: [{ id: "age", kind: "date", on: "2026-10-31" }] },
			anchors: [{ path: "milestones.ready.criteria.age.on", person: "me", age: 55 }],
		})
	})

	test("a condition whose kind changes takes a new id, and keeps the other ids", () => {
		const draft = draftOf(DOC.milestones?.[0], CONTEXT.household)
		const changed = {
			...draft,
			criteria: [
				{
					...draft.criteria[0]!,
					kind: "amount",
					figure: "netWorth",
					comparison: "atMost",
					amount: "1.00",
					terms: "real",
				},
				draft.criteria[1]!,
			],
		}
		const result = buildMilestone(changed, { ...CONTEXT, stored: DOC.milestones?.[0] })
		expect(result).toMatchObject({ ok: true, criterionIds: ["amount", "after"] })
	})

	test("before writes negative months, and times become num and den", () => {
		const draft = {
			...one("multiple", {
				figure: "accounts",
				accounts: ["home"],
				comparison: "atMost",
				base: "trailing12Months",
				times: "0.25",
				terms: "real",
			}),
			criteria: [
				{
					...emptyCriterion(),
					kind: "after",
					milestone: "retire",
					direction: "before",
					months: "6",
				},
				{
					...emptyCriterion(),
					kind: "multiple",
					figure: "accounts",
					accounts: ["home"],
					comparison: "atMost",
					base: "trailing12Months",
					times: "0.25",
					terms: "real",
				},
			],
			combine: "all",
		}
		const result = buildMilestone(draft, CONTEXT)
		expect(result).toMatchObject({
			ok: true,
			milestone: {
				criteria: [
					{ kind: "milestone", months: -6 },
					{ kind: "multiple", num: 25, den: 100, base: { expenses: "trailing12Months" } },
				],
			},
		})
	})
})

describe("the problems the form shows", () => {
	test("a new Milestone with no name and an unchosen condition sends nothing", () => {
		expect(buildMilestone(emptyDraft(), CONTEXT)).toEqual({
			ok: false,
			problems: {
				name: "Enter a name for the Milestone.",
				"criteria.0.kind": "Choose what the condition waits for.",
			},
		})
	})

	test("each kind's unchosen fields are problems at their own field", () => {
		const found = (draft: MilestoneDraft) => {
			const result = buildMilestone(draft, CONTEXT)
			return result.ok ? [] : Object.keys(result.problems)
		}
		expect(found(one("date"))).toEqual(["criteria.0.date"])
		expect(found(one("age"))).toEqual(["criteria.0.person", "criteria.0.age"])
		expect(found(one("after"))).toEqual([
			"criteria.0.milestone",
			"criteria.0.direction",
			"criteria.0.months",
		])
		expect(found(one("amount"))).toEqual([
			"criteria.0.figure",
			"criteria.0.comparison",
			"criteria.0.terms",
			"criteria.0.amount",
		])
		expect(found(one("multiple"))).toEqual([
			"criteria.0.figure",
			"criteria.0.comparison",
			"criteria.0.terms",
			"criteria.0.times",
			"criteria.0.base",
		])
	})

	test("the Accounts checklist needs an Account, for the figure and for the other figure", () => {
		const draft = one("multiple", {
			figure: "accounts",
			comparison: "atLeast",
			base: "accounts",
			times: "1",
			terms: "real",
		})
		expect(buildMilestone(draft, CONTEXT)).toMatchObject({
			ok: false,
			problems: {
				"criteria.0.accounts": "Choose at least one Account.",
				"criteria.0.baseAccounts": "Choose at least one Account for the other figure.",
			},
		})
	})
})
