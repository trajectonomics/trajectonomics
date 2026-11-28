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

/** A stored Milestone with two date Criteria, whose ids an edit may take: `date` and `age`. */
function pair() {
	return {
		id: "pair",
		displayLabel: "Pair",
		combine: "all" as const,
		criteria: [
			{ id: "date", kind: "date" as const, on: "2030-01-01" },
			{ id: "age", kind: "date" as const, on: "2031-01-01" },
		],
	}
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
			...emptyDraft(),
			name: "Ready",
			combine: "all" as const,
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

	test("a kind that changed takes an id no stored condition holds, so two conditions never share one", () => {
		const stored = pair()
		const firstToAge = buildMilestone(
			{
				...emptyDraft(),
				name: "Pair",
				combine: "all",
				criteria: [
					{ ...emptyCriterion(), id: "date", kind: "age", person: "me", age: "60" },
					{ ...emptyCriterion(), id: "age", kind: "date", date: "2031-01-01" },
				],
			},
			{ ...CONTEXT, stored },
		)
		expect(firstToAge).toMatchObject({ ok: true, criterionIds: ["age-2", "age"] })
	})

	test("a stored date a household anchor pins, switched to On a date, takes a new id", () => {
		const draft = {
			...draftOf(STOP_WORK_ENTRY, CONTEXT.household),
			criteria: [{ ...emptyCriterion(), id: "age", kind: "date", date: "2030-01-01" }],
		}
		const result = buildMilestone(draft, { ...CONTEXT, stored: STOP_WORK_ENTRY })
		expect(result).toMatchObject({ ok: true, criterionIds: ["date"] })
	})

	test("removing an age and adding a new one in the same save never reuses its id", () => {
		const stored = pair()
		const result = buildMilestone(
			{
				...emptyDraft(),
				name: "Pair",
				combine: "all",
				criteria: [
					{ ...emptyCriterion(), id: "date", kind: "date", date: "2030-01-01" },
					{ ...emptyCriterion(), kind: "age", person: "me", age: "61" },
				],
			},
			{ ...CONTEXT, stored },
		)
		expect(result).toMatchObject({ ok: true, criterionIds: ["date", "age-2"] })
	})

	test("an unlabelled stored Milestone keeps no displayLabel while its name stays its id", () => {
		const stored = {
			id: "quiet",
			combine: "all" as const,
			criteria: [{ id: "date", kind: "date" as const, on: "2030-01-01" }],
		}
		const kept = buildMilestone(draftOf(stored, null), { ...CONTEXT, stored })
		expect(kept).toMatchObject({ ok: true, milestone: stored })
		expect(kept.ok && "displayLabel" in kept.milestone).toBe(false)
		const renamed = buildMilestone(
			{ ...draftOf(stored, null), name: "Quiet years" },
			{ ...CONTEXT, stored },
		)
		expect(renamed).toMatchObject({ ok: true, milestone: { displayLabel: "Quiet years" } })
	})
})
