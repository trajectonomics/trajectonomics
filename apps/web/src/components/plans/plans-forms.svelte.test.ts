import { expect, test } from "bun:test"
import { render } from "svelte/server"
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import NewPlanForm from "./NewPlanForm.svelte"

const noop = () => {}
const stored = ["base", "retire-early", "extra"]

test.skipIf(ONE_PLAN_MVP)("a new plan starts from my accounts or from a copy of a plan", () => {
	const body = render(NewPlanForm, {
		props: {
			stored,
			names: ["base", "retire-early"],
			asOf: "2026-10-31",
			copyOf: "",
			onDone: noop,
		},
	}).body
	expect(body).toContain("From my accounts today")
	expect(body).toContain("A copy of")
	expect(body).toContain('<option value="retire-early"')
})

test.skipIf(ONE_PLAN_MVP)(
	"the Copy action fixes the plan it copies and offers no other start",
	() => {
		const body = render(NewPlanForm, {
			props: { stored, names: ["base"], asOf: "2026-10-31", copyOf: "base", onDone: noop },
		}).body
		expect(body).toContain("A copy of base.")
		expect(body).not.toContain("From my accounts today")
	},
)
