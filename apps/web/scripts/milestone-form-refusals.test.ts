// The Milestone form's refusals against the real openretire (web ADR 0035): each is in the CLI's own words, and its path, in
// the core's index form or the decimal conversion's id form, names the form field it is shown at.

import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test"
import { emptyCriterion } from "../src/lib/view/milestones/draft"
import { milestoneFieldsOfRefusal, milestoneShown } from "../src/lib/view/milestones/refusal"
import { SLOW_MS } from "./edit-fixture.test-support"
import { settle } from "./editor-running.test-support"
import { one, prepare, stored, writePlan } from "./milestone-form.test-support"
import {
	disposeMilestones,
	PLAN,
	planOf,
	post,
	setupMilestones,
} from "./milestone-ledger.test-support"

beforeAll(async () => {
	await setupMilestones()
}, SLOW_MS)
afterEach(settle, SLOW_MS)
afterAll(disposeMilestones)

/** A test against the real CLI: a fresh ledger takes a while per Edit. */
const slow = (name: string, run: () => Promise<void>) => test(name, run, SLOW_MS)

/** The refusal of a prepared save, which the CLI must not take. */
async function refused(made: ReturnType<typeof prepare>) {
	const answer = await writePlan(made)
	if (answer.ok) throw new Error("the CLI took it")
	return answer.error
}

describe("a refusal is in the CLI's words, at the field its path names", () => {
	slow(
		"an unknown Milestone lands on the condition's milestone, in the core's index form",
		async () => {
			const made = prepare(
				one("after", { milestone: "nowhere", direction: "after", months: "1" }, "Ghost"),
			)
			const error = await refused(made)
			expect(error.message).toContain("UNKNOWN_MILESTONE")
			expect(error.path).toBe(`document.milestones.${made.layout.at}.criteria.0.milestone`)
			expect(milestoneFieldsOfRefusal(error, made.layout)).toEqual(["criteria.0.milestone"])
			const field = "criteria.0.milestone"
			expect(milestoneShown({}, error, error.message, made.layout).at(field)).toBe(error.message)
		},
	)

	slow("a cycle lands on the milestone its path names, which is the one being edited", async () => {
		const { entry, draft } = stored("cycle-b")
		const made = prepare(
			{
				...draft,
				criteria: [
					{
						...emptyCriterion(),
						kind: "after",
						milestone: "cycle-a",
						direction: "after",
						months: "1",
					},
				],
			},
			entry,
		)
		const error = await refused(made)
		expect(error.message).toContain("MILESTONE_CYCLE")
		expect(error.path).toBe(`document.milestones.${made.layout.at}.criteria.0.milestone`)
		expect(milestoneFieldsOfRefusal(error, made.layout)).toEqual(["criteria.0.milestone"])
	})

	slow("a figure over Accounts of two kinds lands on the condition's accounts", async () => {
		const [asset, , loan] = planOf().doc.accounts
		const made = prepare(
			one(
				"amount",
				{
					figure: "accounts",
					accounts: [asset?.id ?? "", loan?.id ?? ""],
					comparison: "atLeast",
					amount: "1.00",
					terms: "real",
				},
				"Mixed",
			),
		)
		const error = await refused(made)
		expect(error.message).toContain("MIXED_METRIC_ACCOUNTS")
		expect(milestoneFieldsOfRefusal(error, made.layout)).toEqual(["criteria.0.accounts"])
	})

	slow(
		"an amount with a third place is the conversion's id form, and lands on the amount",
		async () => {
			const made = prepare(
				one(
					"amount",
					{ figure: "netWorth", comparison: "atLeast", amount: "1.005", terms: "nominal" },
					"Third place",
				),
			)
			const error = await refused(made)
			expect(error.message).toContain("more than 2 decimal places")
			expect(error.path).toBe(
				`document.milestones.${made.built.milestone.id}.criteria.${made.built.criterionIds[0]}.amount`,
			)
			expect(milestoneFieldsOfRefusal(error, made.layout)).toEqual(["criteria.0.amount"])
		},
	)

	slow("a name the CLI refuses lands on the form's name", async () => {
		const plan = planOf()
		const at = plan.doc.milestones?.length ?? 0
		const answer = await post({
			kind: "apply-plan",
			name: PLAN,
			contentHash: plan.contentHash,
			document: {
				...plan.doc,
				milestones: [
					...(plan.doc.milestones ?? []),
					{
						id: "long-name",
						displayLabel: "a".repeat(81),
						combine: "all",
						criteria: [{ id: "date", kind: "date", on: "2030-01-02" }],
					},
				],
			},
		})
		if (answer.ok) throw new Error("the CLI took it")
		expect(answer.error.message).toContain("INVALID_LABEL")
		const layout = { id: "long-name", at, criteria: ["date"], anchors: [] }
		expect(milestoneFieldsOfRefusal(answer.error, layout)).toEqual(["name"])
	})
})
