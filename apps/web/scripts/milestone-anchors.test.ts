// The Milestone form's age anchors against the real openretire (web ADR 0035): a dropped anchor, and a refused write put back.

import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test"
import { scenarioDocument, scenarioShow } from "../src/lib/contract"
import { withoutMilestone } from "../src/lib/view/milestones/document"
import { emptyCriterion, emptyDraft } from "../src/lib/view/milestones/draft"
import { sameJson } from "../src/lib/view/milestones/saves"
import { SLOW_MS } from "./edit-fixture.test-support"
import { settle } from "./editor-running.test-support"
import {
	layoutAfter,
	prepare,
	shownBy,
	stored,
	writeHousehold,
	writePlan,
} from "./milestone-form.test-support"
import {
	disposeMilestones,
	PLAN,
	planOf,
	post,
	setupMilestones,
	traj,
} from "./milestone-ledger.test-support"

beforeAll(async () => {
	await setupMilestones()
}, SLOW_MS)
afterEach(settle, SLOW_MS)
afterAll(disposeMilestones)

/** A test against the real CLI: a fresh ledger takes a while per Edit. */
const slow = (name: string, run: () => Promise<void>) => test(name, run, SLOW_MS)

/** A Milestone of two age conditions, saved through the form's own plan and household writes. */
async function twoAges(name: string): Promise<string> {
	const made = prepare({
		...emptyDraft(),
		name,
		combine: "all",
		criteria: [
			{ ...emptyCriterion(), kind: "age", person: "me", age: "55" },
			{ ...emptyCriterion(), kind: "age", person: "me", age: "65" },
		],
	})
	const planWrite = await writePlan(made)
	expect(planWrite.ok).toBe(true)
	expect((await writeHousehold(planWrite, made)).ok).toBe(true)
	return made.built.milestone.id
}

/** One age condition's anchor of a Milestone. */
function anchorOf(id: string, criterion: string, age: number) {
	return { path: `milestones.${id}.criteria.${criterion}.on`, person: "me", age }
}

function anchorsOf(id: string) {
	return (planOf().household?.anchors ?? []).filter((anchor) =>
		anchor.path.startsWith(`milestones.${id}.`),
	)
}

describe("an age's anchor follows the plan", () => {
	slow(
		"removing one of two ages sends no household write, and the apply drops its anchor",
		async () => {
			const id = await twoAges("Two ages")
			const { entry, draft } = stored(id)
			const made = prepare({ ...draft, criteria: [draft.criteria[1]!] }, entry)
			expect(made.built.anchors).toEqual([anchorOf(id, "age-2", 65)])
			const planWrite = await writePlan(made)
			expect(planWrite.ok).toBe(true)
			expect(made.saves.household).toBeNull()
			expect(anchorsOf(id)).toEqual([anchorOf(id, "age-2", 65)])
			expect(stored(id).draft.criteria).toMatchObject([{ kind: "age", age: "65" }])
		},
	)

	slow(
		"changing an age to a date while editing another age writes both, and drops the old anchor",
		async () => {
			const id = await twoAges("Mixed ages")
			const { entry, draft } = stored(id)
			const made = prepare(
				{
					...draft,
					criteria: [
						{
							...emptyCriterion(),
							id: draft.criteria[0]?.id ?? "",
							kind: "date",
							date: "2033-01-01",
						},
						{ ...draft.criteria[1]!, age: "66" },
					],
				},
				entry,
			)
			expect(made.built.criterionIds).toEqual(["date", "age-2"])
			const planWrite = await writePlan(made)
			expect(planWrite.ok).toBe(true)
			expect((await writeHousehold(planWrite, made)).ok).toBe(true)
			const back = stored(id).draft
			expect(back.criteria[0]).toMatchObject({ kind: "date", date: "2033-01-01" })
			expect(back.criteria[1]).toMatchObject({ kind: "age", person: "me", age: "66" })
			expect(anchorsOf(id)).toEqual([anchorOf(id, "age-2", 66)])
		},
	)

	slow(
		"a pinned date switched to a typed date drops its anchor and writes no household",
		async () => {
			const made = prepare({
				...emptyDraft(),
				name: "Pinned",
				criteria: [{ ...emptyCriterion(), kind: "age", person: "me", age: "58" }],
			})
			const planWrite = await writePlan(made)
			expect(planWrite.ok).toBe(true)
			expect((await writeHousehold(planWrite, made)).ok).toBe(true)
			const id = made.built.milestone.id
			const { entry, draft } = stored(id)
			expect(draft.criteria[0]).toMatchObject({ kind: "age", age: "58" })
			const typed = {
				...draft,
				criteria: [{ ...emptyCriterion(), kind: "date", date: "2032-02-02" }],
			}
			const edited = prepare(typed, entry)
			expect(edited.built.anchors).toEqual([])
			expect(edited.saves.household).toBeNull()
			expect((await writePlan(edited)).ok).toBe(true)
			expect(stored(id).draft.criteria[0]).toMatchObject({ kind: "date", date: "2032-02-02" })
			expect(anchorsOf(id)).toEqual([])
		},
	)
})

describe("a refused household write", () => {
	slow("puts the document and every anchor back as they were read", async () => {
		const id = await twoAges("Refused ages")
		const before = planOf()
		const { entry, draft } = stored(id)
		const edited = prepare({ ...draft, criteria: [{ ...draft.criteria[0]!, age: "56" }] }, entry)
		const planWrite = await writePlan(edited)
		expect(planWrite.ok).toBe(true)
		const afterPlan = shownBy(planWrite)
		// The apply dropped the removed age's anchor, so the page's put-back must restore the household too.
		expect(afterPlan.scenario.household?.anchors.length).toBeLessThan(
			before.household?.anchors.length ?? 0,
		)
		const refused = await post({
			kind: "set-household",
			name: PLAN,
			householdHash: afterPlan.scenario.householdHash,
			household: {
				...afterPlan.scenario.household!,
				anchors: [
					...afterPlan.scenario.household!.anchors,
					{ path: "milestones.ghost.criteria.age.on", person: "nobody", age: 3 },
				],
			},
		})
		expect(refused.ok).toBe(false)
		expect(layoutAfter(planWrite, edited).anchors.length).toBeGreaterThan(0)
		const putBack = await post({
			kind: "apply-plan",
			name: PLAN,
			contentHash: afterPlan.scenario.contentHash,
			document: before.doc,
		})
		expect(putBack.ok).toBe(true)
		const back = shownBy(putBack)
		const restored = await post({
			kind: "set-household",
			name: PLAN,
			householdHash: back.scenario.householdHash,
			household: before.household,
		})
		expect(restored.ok).toBe(true)
		const now = planOf()
		expect(sameJson(now.doc, before.doc)).toBe(true)
		expect(now.household).toEqual(before.household)
	})
})

describe("deleting the only Milestone", () => {
	slow("leaves the milestones key out, which openretire takes", async () => {
		const name = "solo"
		const document = {
			...planOf().doc,
			milestones: [
				{
					id: "only",
					combine: "all",
					criteria: [{ id: "date", kind: "date", on: "2030-01-01" }],
				},
			],
		}
		traj(["scenario", "apply", name, "--file", "-", "--decimal", "--json"], document)
		const read = () =>
			scenarioShow.parse(JSON.parse(traj(["scenario", "show", "--decimal", "--json", "--", name])))
		const solo = scenarioDocument.parse(read().scenario.document)
		const without = withoutMilestone(solo, "only")
		expect("milestones" in without).toBe(false)
		const answer = await post({
			kind: "apply-plan",
			name,
			contentHash: read().scenario.contentHash,
			document: without,
		})
		expect(answer.ok).toBe(true)
		expect("milestones" in scenarioDocument.parse(read().scenario.document)).toBe(false)
	})
})
