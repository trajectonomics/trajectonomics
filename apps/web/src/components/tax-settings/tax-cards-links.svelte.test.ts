import { expect, test } from "bun:test"
import { render } from "svelte/server"
import { HASH } from "../../client/what-if.test-support"
import type { ScenarioDocument, ScenarioShow, TaxProfile } from "../../lib/contract"
import { brandHouseholdHash } from "../../lib/contract/household-hash.test-support"
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import { planDocument } from "../../lib/view/plan-items/fixtures.test-support"
import TaxProfileCard from "./TaxProfileCard.svelte"
import { NOT_STATED } from "./tax-not-stated.test-support"

const profile: TaxProfile = {
	tax: "th-2026",
	filingStatus: "married_joint",
	children: 2,
	childrenAtHigherRate: 1,
	lifeInsurance: 20000,
}

function labelled(): ScenarioDocument {
	const plan = planDocument()
	return {
		...plan,
		flows: plan.flows.map((flow) =>
			flow.kind === "income" ? { ...flow, label: "income.section40_1" } : flow,
		),
	}
}

const show = (document: ScenarioDocument): ScenarioShow["scenario"] => ({
	id: "id",
	name: "base",
	contentHash: HASH,
	householdHash: brandHouseholdHash(HASH),
	forkedFrom: null,
	version: 1,
	createdAt: "2026-11-01T00:00:00Z",
	updatedAt: "2026-11-01T00:00:00Z",
	document,
	household: null,
	tax: profile,
	taxed: true,
	taxAllowances: { stated: ["children", "lifeInsurance"], notStated: NOT_STATED },
})
const card = () =>
	render(TaxProfileCard, { props: { name: "base", show: show(labelled()), editable: true } }).body

test.skipIf(ONE_PLAN_MVP)(
	"lists what is not in the plan yet under the cards, each opening a drawer, and a contribution class links out",
	() => {
		const body = card()
		expect(body).toContain("Not in your plan yet")
		expect(body).toMatch(/<button[^>]*>\s*Parents you support\s*<\/button>/)
		expect(body).toMatch(/<button[^>]*>\s*Home-loan interest\s*<\/button>/)
		expect(body).not.toMatch(/<button[^>]*>\s*Life insurance premiums\s*<\/button>/)
		expect(body).toContain('href="/optimize/allowances/"')
		expect(body).toContain("ThaiESG contributions")
		expect(body.indexOf("Not in your plan yet")).toBeGreaterThan(
			body.indexOf("Edit social security"),
		)
	},
)
