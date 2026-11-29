import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { snapshotPeople } from "../../lib/view/item-names"
import { taxStepsOf } from "../../lib/view/tax/steps"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import TaxStep from "./TaxStep.svelte"

const MONTH = "2026-10"
const base = taxStepsOf(DEMO, "base", null, MONTH)
if (base === null) throw new Error("the Demo has a checklist for base")

describe("TaxStep: one row of the checklist", () => {
	test("a skipped row shows muted, with an Undo skip control", () => {
		const body = render(TaxStep, {
			props: { step: base.steps[0] ?? ({} as never), skipped: true, onSkip: () => {} },
		}).body
		expect(body).toContain("opacity-60")
		expect(body).toContain("Undo skip")
		expect(body).toContain('aria-label="Undo skip: Put up to 324,000.00 more into RMF"')
	})

	test("a done row has a tick in place of a Skip control", () => {
		const body = render(TaxStep, {
			props: {
				step: {
					kind: "fund",
					key: "fund:allowance.retirement.rmf",
					name: "RMF",
					person: null,
					state: "done",
					saving: null,
					extra: "324000.00",
					why: "The yearly budget is used.",
					href: "/optimize/allowances/",
				},
				skipped: false,
				onSkip: () => {},
			},
		}).body
		expect(body).toContain('aria-label="Done"')
		expect(body).toContain("The yearly budget is used.")
		expect(body).not.toContain("Skip:")
	})

	test("the joint plan's rows name people from the Snapshot's household", () => {
		const joint = taxStepsOf(DEMO, "joint", null, MONTH)
		expect(joint?.steps.some((step) => step.kind === "fund" && step.person === "You")).toBe(true)
		expect(snapshotPeople(DEMO, ["joint"])["joint"]?.size).toBeGreaterThan(1)
	})
})
