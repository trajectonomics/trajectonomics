/**
 * The Tax page's "Lower your tax" checklist: the funds of the year in view, the choice to read them,
 * and the claims the plan has not stated yet. Pure: every figure is the CLI's, never worked out here.
 */
import type { ProjectionAllowances, ProjectionRun, ScenarioShow, Snapshot } from "../../contract"
import { formatMoney, maskMoney } from "../../format"
import { NO_PEOPLE, type PersonNames, snapshotPeople } from "../item-names"
import { ONE_PLAN_MVP } from "../mvp"
import { claimsHolderOf } from "../tax-settings/holders"
import { taxYearFor } from "./current-year"
import { type ClaimStep, claimSteps } from "./step-claims"
import { type FundStep, fundSteps } from "./step-funds"

/** The step that asks for allowance labels when no `projection allowances` read was made. */
export interface ChooseStep {
	readonly kind: "choose"
	readonly key: "choose"
	readonly state: "todo"
	readonly href: string
}

export type TaxStep = FundStep | ChooseStep | ClaimStep

/** One plan's checklist, keyed to the Scenario so a skip belongs to one plan only. */
export interface TaxSteps {
	readonly planKey: string
	readonly currency: string
	readonly saving: string | null
	readonly steps: readonly TaxStep[]
}

/** The words of one step's title, for the Skip control's accessible name. */
export function stepTitle(step: TaxStep, hidden = false): string {
	if (step.kind === "fund") {
		const whose = step.person === null ? "" : ` (${step.person})`
		if (step.state === "done") return `${step.name}${whose}`
		return `Put up to ${hidden ? maskMoney(step.extra) : formatMoney(step.extra)} more into ${step.name}${whose}`
	}
	return step.kind === "choose" ? "Choose the funds to check" : step.title
}

/** The inputs of the checklist: the Reads of one plan and the Return and month the page shows. */
export interface TaxStepsInput {
	readonly plan: string
	readonly run: ProjectionRun | null
	readonly allowances: ProjectionAllowances | null
	readonly shown: ScenarioShow["scenario"] | null
	readonly filer: string | null
	readonly month: string
	readonly people: PersonNames
	readonly claimsHolder: string | null
}

/** The checklist of one Return's year, or null when the page has no steps to show. */
export function taxSteps(input: TaxStepsInput): TaxSteps | null {
	const { plan, run, allowances, shown, filer, month, people, claimsHolder } = input
	if (run === null || run.tax === "not_applied") return null
	const years = filer === null ? run.taxYears : run.taxYears.filter((year) => year.filer === filer)
	const year = taxYearFor(month, years, run.asOf)
	if (year === null) return null
	const funds =
		allowances === null
			? { steps: [] as FundStep[], saving: null }
			: fundSteps(allowances, filer, year.from, people, claimsHolder)
	// One-plan MVP: the to-do has no link and points at a hidden page (web ADR 0051).
	const choose: ChooseStep[] =
		allowances === null && !ONE_PLAN_MVP
			? [{ kind: "choose", key: "choose", state: "todo", href: "/optimize/allowances/" }]
			: []
	const steps: TaxStep[] = [...funds.steps, ...choose, ...claimSteps(shown, filer, claimsHolder)]
	if (steps.length === 0) return null
	return {
		planKey: shown?.id ?? `plan:${plan}`,
		currency: run.currency,
		saving: funds.saving,
		steps,
	}
}

/** The checklist from the Snapshot's own Reads, picking the successful ones by plan name. */
export function taxStepsOf(
	snapshot: Snapshot,
	plan: string,
	filer: string | null,
	month: string,
): TaxSteps | null {
	const projection = snapshot.reads.projections[plan]
	const allowance = snapshot.reads.allowances[plan]
	const shownRead = snapshot.reads.documents[plan]
	return taxSteps({
		plan,
		run: projection?.ok === true ? projection.data : null,
		allowances: allowance?.ok === true ? allowance.data : null,
		shown: shownRead?.ok === true ? shownRead.data.scenario : null,
		filer,
		month,
		people: snapshotPeople(snapshot, [plan])[plan] ?? NO_PEOPLE,
		claimsHolder: claimsHolderOf(snapshot, plan),
	})
}
