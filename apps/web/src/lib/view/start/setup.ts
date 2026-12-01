import type { ScenarioDocument, ScenarioList, ScenarioShow, Snapshot } from "../../contract"
import type { StartStep } from "./steps"

/** The name the setup gives the plan it writes, which tells its own plan from one made in traj. */
export const SETUP_PLAN_NAME = "My plan"

/** The id of the Milestone whose presence means the setup is over. */
export const STOP_WORK = "stop-work"

/** The jobs that get no pay row of their own. */
const NO_WORK: ReadonlySet<string> = new Set(["student", "homemaker", "retired"])

/** One plan as `scenario list` states it. */
type PlanRow = ScenarioList["scenarios"][number]

/**
 * The setup plan's own `scenario show`: the main plan, named "My plan", whose household is version 3 (design I
 * amendments 2). Nothing in traj makes that name, and a hand-written household is version 1 or 2 unless its author
 * opts into v3, so a plan a CLI user made is told apart. Null for any other plan, or a failed read.
 */
export function setupPlanOf(
	plans: readonly PlanRow[],
	shown: ScenarioShow["scenario"] | null,
): ScenarioShow["scenario"] | null {
	const main = plans.find((plan) => plan.main === true)
	if (main?.name !== SETUP_PLAN_NAME) return null
	if (shown === null || shown.name !== SETUP_PLAN_NAME) return null
	return shown.household?.schemaVersion === 3 ? shown : null
}

/**
 * Whether the ledger holds only a plan a refused save left before `scenario main` ran (design I): one plan, named
 * "My plan", not main, either with a version 3 household (a refused later save, or a step-You save, which asks no
 * job) or with no household and no Flow (a refused first save, which runs on step You before any income or cost
 * exists). The next save completes it, so the setup must stay reachable. A plan a CLI user made under that name
 * states a version 1 or 2 household, so it is never taken.
 */
export function halfMadeSetupOf(
	plans: readonly PlanRow[],
	shown: ScenarioShow["scenario"] | null,
): boolean {
	const [only] = plans
	if (plans.length !== 1 || only === undefined) return false
	if (only.name !== SETUP_PLAN_NAME || only.main === true) return false
	if (shown === null || shown.name !== SETUP_PLAN_NAME) return false
	const { household, document: plan } = shown
	if (household === null) return plan.flows.length === 0
	return household.schemaVersion === 3
}

/** The Snapshot's `scenario show` of "My plan", or null when it holds none or the read failed. */
function shownSetupPlan(snapshot: Snapshot): ScenarioShow["scenario"] | null {
	const read = snapshot.reads.documents?.[SETUP_PLAN_NAME]
	return read?.ok === true && read.data.scenario.name === SETUP_PLAN_NAME
		? read.data.scenario
		: null
}

/** The setup plan a Snapshot holds, for the gate. */
export function setupPlan(snapshot: Snapshot): ScenarioShow["scenario"] | null {
	const plans = snapshot.reads.scenarios
	return plans.ok ? setupPlanOf(plans.data.scenarios, shownSetupPlan(snapshot)) : null
}

/** Whether a Snapshot holds the half-made plan a refused save left, for the gate. */
export function halfMadeSetup(snapshot: Snapshot): boolean {
	const plans = snapshot.reads.scenarios
	return plans.ok && halfMadeSetupOf(plans.data.scenarios, shownSetupPlan(snapshot))
}

/** The id a Milestone entry states, or null when it states none. */
function milestoneId(entry: unknown): string | null {
	if (typeof entry !== "object" || entry === null || !("id" in entry)) return null
	return typeof entry.id === "string" ? entry.id : null
}

/** Whether the plan's document states an income Flow. */
export function hasIncome(plan: ScenarioDocument): boolean {
	return plan.flows.some((flow) => flow.kind === "income")
}

/** Whether the plan's document states an expense Flow. */
export function hasExpense(plan: ScenarioDocument): boolean {
	return plan.flows.some((flow) => flow.kind === "expense")
}

/** Whether the plan stores a tax profile or holds a tax Levy. */
export function isTaxed(plan: ScenarioShow["scenario"]): boolean {
	return (plan.tax ?? null) !== null || plan.taxed === true
}

/** Whether the plan's document declares the stop-work Milestone. */
export function hasStopWork(plan: ScenarioDocument): boolean {
	return (plan.milestones ?? []).some((entry) => milestoneId(entry) === STOP_WORK)
}

/** Whether the ledger holds an open asset or liability Account. */
export function hasOpenAccount(snapshot: Snapshot): boolean {
	const accounts = snapshot.reads.accounts
	return (
		accounts.ok &&
		accounts.data.accounts.some(
			(account) =>
				account.archivedAt === null && (account.type === "asset" || account.type === "liability"),
		)
	)
}

/** Whether one setup step is done, read from the setup plan and the ledger. */
export function stepDone(
	step: StartStep,
	snapshot: Snapshot,
	plan: ScenarioShow["scenario"],
): boolean {
	if (step === "you") return plan.household !== null
	if (step === "work") {
		if (hasIncome(plan.document)) return true
		const adults = plan.household?.people.filter((person) => person.role !== "dependent") ?? []
		return (
			adults.length > 0 &&
			adults.every((person) => person.work !== undefined && NO_WORK.has(person.work))
		)
	}
	if (step === "spending") return hasExpense(plan.document)
	if (step === "have") return hasOpenAccount(snapshot)
	if (step === "tax") return !hasIncome(plan.document) || isTaxed(plan)
	return hasStopWork(plan.document)
}
