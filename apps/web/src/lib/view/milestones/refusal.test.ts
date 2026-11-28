import { describe, expect, test } from "bun:test"
import type { ErrorBody } from "../../contract"
import { buildMilestone } from "./build"
import { CONTEXT, DOC, HOUSEHOLD } from "./plans.test-support"
import { draftOf } from "./read"
import { layoutOf, milestoneFieldsOfRefusal, milestoneShown } from "./refusal"

const built = buildMilestone(draftOf(DOC.milestones?.[0], CONTEXT.household), {
	...CONTEXT,
	stored: DOC.milestones?.[0],
})
if (!built.ok) throw new Error("the stored retire builds")
const LAYOUT = layoutOf(built, 0, HOUSEHOLD)

/** A refusal at a path, in the CLI's envelope. */
function refusal(path: string): ErrorBody {
	return { code: "invalid_input", exitCode: 1, message: "The CLI said no.", path }
}

describe("the field a refusal names", () => {
	test("the core's index form lands on the condition and its field", () => {
		expect(
			milestoneFieldsOfRefusal(refusal("document.milestones.0.criteria.1.amount"), LAYOUT),
		).toEqual(["criteria.1.amount"])
		expect(
			milestoneFieldsOfRefusal(refusal("document.milestones.0.criteria.0.on"), LAYOUT),
		).toEqual(["criteria.0.person", "criteria.0.age"])
	})

	test("the conversion's id form lands on the same fields, matched by id first", () => {
		expect(
			milestoneFieldsOfRefusal(
				refusal("document.milestones.retire.criteria.after.milestone"),
				LAYOUT,
			),
		).toEqual(["criteria.1.milestone"])
		expect(
			milestoneFieldsOfRefusal(refusal("document.milestones.retire.criteria.age.on"), LAYOUT),
		).toEqual(["criteria.0.person", "criteria.0.age"])
	})

	test("a Milestone the document holds at another index is matched by that index too", () => {
		const third = { ...LAYOUT, at: 2 }
		expect(
			milestoneFieldsOfRefusal(refusal("document.milestones.2.criteria.0.amount"), third),
		).toEqual(["criteria.0.amount"])
		expect(
			milestoneFieldsOfRefusal(refusal("document.milestones.1.criteria.0.amount"), third),
		).toEqual([])
	})

	test("the Milestone's name, id and combine land on their own fields", () => {
		expect(
			milestoneFieldsOfRefusal(refusal("document.milestones.retire.displayLabel"), LAYOUT),
		).toEqual(["name"])
		expect(milestoneFieldsOfRefusal(refusal("document.milestones.0.id"), LAYOUT)).toEqual(["name"])
		expect(milestoneFieldsOfRefusal(refusal("document.milestones.retire.combine"), LAYOUT)).toEqual(
			["combine"],
		)
	})

	test("a metric's Accounts, a base's Accounts, times, comparison and terms land on their fields", () => {
		const fields = (path: string) => milestoneFieldsOfRefusal(refusal(path), LAYOUT)
		expect(fields("document.milestones.retire.criteria.after.metric.accounts")).toEqual([
			"criteria.1.accounts",
		])
		expect(fields("document.milestones.retire.criteria.after.base.accounts")).toEqual([
			"criteria.1.baseAccounts",
		])
		expect(fields("document.milestones.retire.criteria.after.num")).toEqual(["criteria.1.times"])
		expect(fields("document.milestones.retire.criteria.after.den")).toEqual(["criteria.1.times"])
		expect(fields("document.milestones.retire.criteria.after.op")).toEqual([
			"criteria.1.comparison",
		])
		expect(fields("document.milestones.retire.criteria.after.terms")).toEqual(["criteria.1.terms"])
	})

	test("a household refusal lands on the person and age of the condition its anchor pins", () => {
		// The household pins `stop-work` first and `retire` second, so `retire`'s age condition is anchor 1.
		expect(milestoneFieldsOfRefusal(refusal("document.anchors.1.path"), LAYOUT)).toEqual([
			"criteria.0.person",
			"criteria.0.age",
		])
		expect(milestoneFieldsOfRefusal(refusal("document.anchors.1"), LAYOUT)).toEqual([
			"criteria.0.person",
			"criteria.0.age",
		])
	})

	test("another Milestone, another path or no path names no field", () => {
		expect(milestoneFieldsOfRefusal(refusal("document.milestones.other.combine"), LAYOUT)).toEqual(
			[],
		)
		expect(milestoneFieldsOfRefusal(refusal("document.flows.salary.amount"), LAYOUT)).toEqual([])
		expect(
			milestoneFieldsOfRefusal(refusal("document.milestones.retire.criteria.nope.amount"), LAYOUT),
		).toEqual([])
		expect(milestoneFieldsOfRefusal(null, LAYOUT)).toEqual([])
	})
})

describe("what the form shows", () => {
	test("the CLI's own sentence is at the field its path names, and problems win over it", () => {
		const shown = milestoneShown(
			{},
			refusal("document.milestones.retire.criteria.after.amount"),
			"The CLI said no.",
			LAYOUT,
		)
		expect(shown.at("criteria.1.amount")).toBe("The CLI said no.")
		expect(shown.at("criteria.0.date")).toBeUndefined()
		expect(shown.general).toBeUndefined()
		const own = milestoneShown(
			{ "criteria.1.amount": "Enter the amount." },
			refusal("document.milestones.retire.criteria.after.amount"),
			"The CLI said no.",
			LAYOUT,
		)
		expect(own.at("criteria.1.amount")).toBe("Enter the amount.")
	})

	test("a refusal that names no field is the whole form's", () => {
		const shown = milestoneShown({}, refusal("scenario.milestones"), "The CLI said no.", LAYOUT)
		expect(shown.general).toBe("The CLI said no.")
	})
})
