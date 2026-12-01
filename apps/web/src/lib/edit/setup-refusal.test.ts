import { describe, expect, test } from "bun:test"
import type { ErrorBody } from "../contract"
import { START_WORDS } from "../view/start/words"
import { coupleBody } from "./setup-couple-fixtures.test-support"
import { setupDocument } from "./setup-document"
import { setupBody, TEMPLATE } from "./setup-fixtures.test-support"
import { setupHousehold } from "./setup-household"
import { type SetupWritten, STOP_ROW, setupRefusal } from "./setup-refusal"

/** What one save built. */
function written(body = coupleBody()): SetupWritten {
	const built = setupDocument(TEMPLATE, body)
	if (!built.ok) throw new Error(built.error.code)
	return { plan: built.document, household: setupHousehold(body) }
}

/** A CLI refusal at a path. */
function cli(code: string, path: string): ErrorBody {
	return { code, exitCode: 2, message: `The CLI says ${code}.`, hint: "Try this next.", path }
}

/** Each `scenario tax` path the CLI reports, and the tax step's field it marks (design H §4). */
const TAX_FIELDS: readonly (readonly [string, string])[] = [
	["--tax", "tax"],
	["--filing-status", "filing"],
	["--label", "labels"],
	["--social-security", "socialSecurity"],
	["--parents", "parents"],
	["--children", "children"],
	["--children-at-higher-rate", "childrenAtHigherRate"],
	["--disabled-care", "disabledCare"],
	["--life-insurance", "lifeInsurance"],
	["--health-insurance", "healthInsurance"],
	["--parent-health-insurance", "parentHealthInsurance"],
	["--spouse-life-insurance", "spouseLifeInsurance"],
	["--mortgage-interest", "mortgageInterest"],
	["--donation2x", "donation2x"],
	["--donation1x", "donation1x"],
]

describe("the setup refusal map", () => {
	test("a tax flag's real CLI path names the tax step's field", () => {
		const plan = written()
		for (const [path, field] of TAX_FIELDS) {
			expect(setupRefusal(cli("invalid_input", path), null, plan).row).toBe(field)
		}
	})

	test("the camelCase key still names its field, and an unknown path names none", () => {
		const plan = written()
		expect(setupRefusal(cli("invalid_input", "sharedMortgageInterest"), null, plan).row).toBe(
			"mortgageInterest",
		)
		expect(setupRefusal(cli("invalid_input", "--not-a-tax-flag"), null, plan).row).toBeNull()
	})

	test("keeps the people a tax refusal names, from its details or a person-qualified value", () => {
		const plan = written()
		const detailed: ErrorBody = {
			...cli("invalid_input", "parents"),
			details: { problem: "OWN_PARENTS_OVER_TWO", persons: ["partner"] },
		}
		expect(setupRefusal(detailed, null, plan).persons).toEqual(["partner"])
		const quoted: ErrorBody = {
			...cli("invalid_input", "parents"),
			message: '--parents: "partner=3" is not a whole count of zero or more.',
		}
		expect(setupRefusal(quoted, null, plan).persons).toEqual(["partner"])
	})

	test("a document flow path goes through the built order to the row id", () => {
		const plan = written(setupBody())
		expect(plan.plan.flows[3]?.id).toBe("out-3")
		expect(setupRefusal(cli("invalid_input", "document.flows.3.amount"), null, plan)).toEqual({
			row: "out-3",
			message: "The CLI says invalid_input.",
			hint: "Try this next.",
			fromCli: true,
		})
	})

	test("a document flow path names its row by the Flow's id as well as its index", () => {
		const plan = written(setupBody())
		expect(setupRefusal(cli("invalid_input", "document.flows.out-2.amount"), null, plan).row).toBe(
			"out-2",
		)
	})

	test("a Milestone path names the stop row, by index or by id", () => {
		const plan = written()
		expect(
			setupRefusal(cli("invalid_input", "document.milestones.0.criteria.0.on"), null, plan).row,
		).toBe(STOP_ROW)
		expect(
			setupRefusal(cli("invalid_input", "document.milestones.stop-work.criteria.0.on"), null, plan)
				.row,
		).toBe(STOP_ROW)
	})

	test("an owner's index goes through the household's owners to their item's row", () => {
		const plan = written()
		expect(plan.household.owners?.[2]?.path).toBe("flows.out-2")
		expect(setupRefusal(cli("invalid_input", "owners.2.person"), null, plan).row).toBe("out-2")
		expect(setupRefusal(cli("invalid_input", "document.owners.0.person"), null, plan).row).toBe(
			"in-1",
		)
	})

	test("a person's index names the person, and an anchor's names its item or the stop row", () => {
		const plan = written()
		expect(
			setupRefusal(cli("invalid_input", "document.people.1.displayLabel"), null, plan).row,
		).toBe("dep-1")
		expect(setupRefusal(cli("invalid_input", "document.anchors.1.path"), null, plan).row).toBe(
			"out-2",
		)
		expect(setupRefusal(cli("invalid_input", "document.anchors.0.age"), null, plan).row).toBe(
			STOP_ROW,
		)
		expect(setupRefusal(cli("invalid_input", "document.pot.1.person"), null, plan).row).toBe(
			"partner",
		)
	})

	test("busy is the page's sentence, and a fallback stands when no failure reached it", () => {
		const plan = written()
		expect(setupRefusal(cli("database_busy", "document.flows.0.amount"), null, plan)).toEqual({
			row: null,
			message: START_WORDS.busy,
			hint: null,
			fromCli: false,
		})
		expect(setupRefusal(null, "Nothing was saved.", null)).toEqual({
			row: null,
			message: "Nothing was saved.",
			hint: null,
			fromCli: false,
		})
	})

	test("a path that names no item maps to no row, and a server code is not the CLI's words", () => {
		const plan = written()
		expect(setupRefusal(cli("invalid_input", "document.flows"), null, plan).row).toBeNull()
		expect(setupRefusal(cli("invalid_input", "document.against"), null, plan).row).toBeNull()
		expect(
			setupRefusal(cli("setup_template_mismatch", "document.flows.0.amount"), null, plan).fromCli,
		).toBe(false)
	})
})
