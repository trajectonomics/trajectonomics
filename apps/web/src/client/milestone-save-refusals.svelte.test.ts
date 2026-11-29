import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import MilestoneDrawer from "../components/milestones/MilestoneDrawer.svelte"
import type { MilestonePlan } from "../lib/view/milestones/plan"
import { draftOf } from "../lib/view/milestones/read"
import { editSession, STALE_PLAN } from "./edit.svelte.js"
import { saveMilestone } from "./milestone-save.js"
import {
	AFTER,
	AGE,
	ANCHOR,
	CONTENT,
	HOUSEHOLD,
	PLAN,
	plan,
	RESTORED,
	refused,
	sent,
	server,
	snapshotWith,
	start,
	stop,
} from "./milestone-save.test-support"
import { submitMilestone } from "./milestone-submit.js"

beforeEach(start)
afterEach(stop)

/** The input every refusal test saves: an age that writes both the plan and the household. */
function input(household = plan().household) {
	return {
		name: PLAN,
		contentHash: CONTENT,
		householdHash: HOUSEHOLD,
		asOf: "2026-10-31",
		doc: plan().document,
		household,
		milestone: AGE,
		anchors: [ANCHOR],
	}
}

describe("a refused household write", () => {
	test("puts the plan back as it was read and keeps the refusal", async () => {
		const error = refused("the Scenario holds no item at document.anchors.0")
		server({ ok: true, snapshot: snapshotWith("after", AFTER) }, error, {
			ok: true,
			snapshot: snapshotWith("restored", RESTORED),
		})
		const result = await saveMilestone(input())
		expect(result).toMatchObject({
			done: false,
			failure: error.error,
			message: error.error.message,
		})
		expect(sent).toHaveLength(3)
		expect(sent[2]).toMatchObject({
			kind: "apply-plan",
			contentHash: "after",
			document: plan().document,
		})
	})

	test("also puts the household back when the apply dropped anchors", async () => {
		const household = plan().household
		if (household === null) throw new Error("the Demo plan has a household")
		const fewer = { ...household, anchors: household.anchors.slice(1) }
		const error = refused("the Scenario holds no item at document.anchors.0")
		server(
			{ ok: true, snapshot: snapshotWith("after", AFTER, fewer) },
			error,
			{ ok: true, snapshot: snapshotWith("restored", RESTORED, fewer) },
			{ ok: true, snapshot: snapshotWith("again", AFTER) },
		)
		const result = await saveMilestone(input(household))
		expect(result.failure).toEqual(error.error)
		expect(sent).toHaveLength(4)
		expect(sent[3]).toMatchObject({
			kind: "set-household",
			name: PLAN,
			householdHash: RESTORED,
			household,
		})
	})

	test("does not put the household back over a change another writer made in between", async () => {
		const household = plan().household
		if (household === null) throw new Error("the Demo plan has a household")
		const fewer = { ...household, anchors: household.anchors.slice(1) }
		const theirs = { ...fewer, people: household.people.slice(0, 1) }
		server(
			{ ok: true, snapshot: snapshotWith("after", AFTER, fewer) },
			refused("the plan changed", "scenario_changed"),
			{ ok: true, snapshot: snapshotWith("restored", RESTORED, theirs) },
		)
		const result = await saveMilestone(input(household))
		expect(sent).toHaveLength(3)
		expect(result.general).toBe(
			"The plan was put back, but its household changed meanwhile, so the ages this save removed were not put back. Reload to see the plan as it is.",
		)
		expect(editSession.stale).toBe(true)
	})

	test("a plan that could not be put back says the milestone was saved but its ages were not set", async () => {
		server({ ok: true, snapshot: snapshotWith("after", AFTER) }, refused("no"), refused("no again"))
		const result = await saveMilestone(input())
		expect(result.general).toBe(
			"The milestone was saved, but its ages were not set. Reload to see the plan as it is.",
		)
		expect(result.failure).toBeNull()
	})

	test("a refusal over a plan that moved on keeps the stale notice after the put-back", async () => {
		const error = refused("the plan changed", "scenario_changed")
		server({ ok: true, snapshot: snapshotWith("after", AFTER) }, error, {
			ok: true,
			snapshot: snapshotWith("restored", RESTORED),
		})
		const result = await saveMilestone(input())
		expect(result.failure?.code).toBe("scenario_changed")
		expect(editSession.stale).toBe(true)
		// The drawer's notice says Reload, as every form's stale refusal does.
		const body = render(MilestoneDrawer, {
			props: {
				open: true,
				plan: {
					name: PLAN,
					doc: plan().document,
					household: plan().household,
					contentHash: CONTENT,
					householdHash: HOUSEHOLD,
					asOf: "2026-10-31",
				},
				id: null,
				onClose: () => {},
			},
		}).body
		expect(body).toContain(STALE_PLAN)
		expect(body).toContain("Reload")
	})

	test("lays a household refusal out in the household the save sent, not the page's", async () => {
		const base = plan().household
		if (base === null) throw new Error("the Demo plan has a household")
		const household = { ...base, anchors: [...base.anchors, ANCHOR] }
		const milestonePlan: MilestonePlan = {
			name: PLAN,
			doc: { ...plan().document, milestones: [AGE] },
			household,
			contentHash: CONTENT,
			householdHash: HOUSEHOLD,
			asOf: "2026-10-31",
		}
		const draft = draftOf(AGE, household)
		const changed = {
			...draft,
			name: "Age now",
			criteria: [{ ...draft.criteria[0]!, age: "61" }],
		}
		// The plan write drops the fund's anchor, so the age lands at index 1 in the household sent, not 2.
		const fewer = {
			...household,
			anchors: household.anchors.filter((anchor) => anchor.path !== "flows.fund.end"),
		}
		const error = {
			ok: false,
			error: {
				code: "invalid_input",
				exitCode: 2,
				message: "the Scenario holds no item at document.anchors.1",
				path: "document.anchors.1",
			},
		}
		server(
			{ ok: true, snapshot: snapshotWith("after", AFTER, fewer) },
			error,
			{ ok: true, snapshot: snapshotWith("restored", RESTORED, fewer) },
			{ ok: true, snapshot: snapshotWith("again", AFTER) },
		)
		const outcome = await submitMilestone(milestonePlan, AGE, changed)
		expect(outcome.layout.anchors).toEqual([{ anchor: 1, at: 0 }])
		expect(outcome.saved?.failure?.path).toBe("document.anchors.1")
	})
})
