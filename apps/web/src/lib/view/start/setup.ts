import type { ScenarioDocument, ScenarioShow, Snapshot } from "../../contract"
import { mainPlan } from "../plans/rows"
import type { StartStep } from "./steps"

/** The name the setup gives the plan it writes, which tells its own plan from one made in traj. */
export const SETUP_PLAN_NAME = "My plan"

/** The id of the Milestone whose presence means the setup is over. */
export const STOP_WORK = "stop-work"

/** The jobs that get no pay row of their own. */
const NO_WORK: ReadonlySet<string> = new Set(["student", "homemaker", "retired"])

/**
 * The setup plan's `scenario show` data: the main plan, named "My plan", whose household holds an adult with
 * `work` set. Only this flow writes `work`, so a plan a CLI user made is told apart. Null for any other plan.
 */
export function setupPlan(snapshot: Snapshot): ScenarioShow["scenario"] | null {
	const name = mainPlan(snapshot)
	if (name !== SETUP_PLAN_NAME) return null
	const read = snapshot.reads.documents?.[name]
	if (read?.ok !== true) return null
	const plan = read.data.scenario
	const adults = plan.household?.people.filter((person) => person.role !== "dependent") ?? []
	return adults.some((person) => person.work !== undefined) ? plan : null
}

/**
 * Whether the ledger holds only the plan a first save left when its household was refused (design I): one plan,
 * named "My plan", not main and with no household. The next save completes it, so the setup must stay reachable;
 * requiring "not main" keeps a CLI user's own main plan of that name out of it.
 */
export function halfMadeSetup(snapshot: Snapshot): boolean {
	const plans = snapshot.reads.scenarios
	if (!plans.ok || plans.data.scenarios.length !== 1) return false
	const [only] = plans.data.scenarios
	if (only === undefined || only.name !== SETUP_PLAN_NAME || only.main) return false
	const read = snapshot.reads.documents?.[SETUP_PLAN_NAME]
	return read === undefined || (read.ok && read.data.scenario.household === null)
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
