import type { Snapshot } from "../../contract"
import { ledgerState } from "../../snapshot/ledger"
import { halfMadeSetup, hasIncome, hasStopWork, setupPlan, stepDone } from "./setup"
import { START_STEPS, type StartStep, stepPath } from "./steps"

/** The Welcome page's own path. */
export const START_PATH = "/start/"

/** Whether the ledger is the empty one the setup starts from: a readable plan list and account list, each empty. */
function isEmptyLedger(snapshot: Snapshot): boolean {
	const accounts = snapshot.reads.accounts
	const plans = snapshot.reads.scenarios
	return (
		accounts.ok &&
		accounts.data.accounts.length === 0 &&
		plans.ok &&
		plans.data.scenarios.length === 0
	)
}

/** Whether the plan list could be read and holds a plan. A failed read proves nothing about the ledger. */
function hasPlans(snapshot: Snapshot): boolean {
	const plans = snapshot.reads.scenarios
	return plans.ok && plans.data.scenarios.length > 0
}

/**
 * The first screen a visit belongs on: Welcome with no ledger, You with a ledger holding nothing, the first
 * unfinished setup step, or the Overview for anything else (design A, and H §1 for the tax step).
 */
export function startRoute(snapshot: Snapshot): string {
	if (ledgerState(snapshot) === "missing") return START_PATH
	if (isEmptyLedger(snapshot) || halfMadeSetup(snapshot)) return stepPath("you")
	const plan = setupPlan(snapshot)
	if (plan === null || hasStopWork(plan.document)) return "/"
	for (const step of START_STEPS) if (!stepDone(step, snapshot, plan)) return stepPath(step)
	return "/"
}

/** What a start screen shows: Welcome, the setup step or its read-only form, or the "made in traj" note. */
export type StartAccess = "welcome" | "setup" | "blocked"

/** What a start screen shows for a Snapshot; a page that cannot write draws the setup read-only. */
export function startAccess(snapshot: Snapshot, editable: boolean): StartAccess {
	if (ledgerState(snapshot) === "missing") return "welcome"
	if (!editable || setupPlan(snapshot) !== null || halfMadeSetup(snapshot)) return "setup"
	// A readable plan list with no plan is the setup, whatever the ledger holds; the "made in traj" note is only
	// for a plan the setup did not make, and a failed read is not one.
	return hasPlans(snapshot) ? "blocked" : "setup"
}

/** The setup steps already done, which the step bar links: none without a setup plan, all once setup is over. */
export function doneSteps(snapshot: Snapshot): readonly StartStep[] {
	const plan = setupPlan(snapshot)
	if (plan === null) return []
	const income = hasIncome(plan.document)
	if (hasStopWork(plan.document)) return START_STEPS.filter((step) => step !== "tax" || income)
	// Tax applies only once the plan states an income Flow: until then the bar greys it out and does not link it,
	// though the resume rule skips it (design H §1).
	return START_STEPS.filter((step) => stepDone(step, snapshot, plan) && (step !== "tax" || income))
}

/**
 * Where a page must send the visit first, or null to stay. No ledger sends every path to Welcome. From `/`,
 * the first unfinished screen is followed once per tab session; a setup plan's Welcome continues to its
 * route. A page that cannot write keeps its own state, apart from the missing ledger.
 */
function continueFromWelcome(snapshot: Snapshot): string | null {
	const route = startRoute(snapshot)
	if (route !== "/") return route
	// A setup plan that is over goes Home; a plan made in traj keeps Welcome for its one sentence. Every other
	// existing ledger starts the setup at You, so Welcome's create-ledger never shows over it.
	if (setupPlan(snapshot) !== null) return "/"
	return hasPlans(snapshot) ? null : stepPath("you")
}

function resumeFromHome(snapshot: Snapshot): string | null {
	const route = startRoute(snapshot)
	return route === "/" || route === START_PATH ? null : route
}

export function startRedirect(input: {
	readonly snapshot: Snapshot | null
	readonly path: string
	readonly editable: boolean
	readonly resumeSeen: boolean
}): string | null {
	const { snapshot, path, editable, resumeSeen } = input
	if (snapshot === null) return null
	if (ledgerState(snapshot) === "missing") return path === START_PATH ? null : START_PATH
	if (!editable) return null
	if (path === START_PATH) return continueFromWelcome(snapshot)
	if (path === "/" && !resumeSeen) return resumeFromHome(snapshot)
	return null
}
