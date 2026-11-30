// Stage one: the Scenarios, the accounts and net worth at the As-of, read concurrently.
import { accountList, netWorth, scenarioList } from "../src/lib/contract"
import { type PlanParams, planStageOne, type StageOneReads } from "../src/lib/snapshot"
import { runPlanned } from "./run-planned"
import type { RunContext } from "./run-traj"

/** Stage one: the Scenarios, the accounts and net worth at the As-of, read concurrently. */
export async function runStageOne(context: RunContext, params: PlanParams): Promise<StageOneReads> {
	const plan = planStageOne(params)
	const [scenarios, accounts, netWorthRead] = await Promise.all([
		runPlanned(context, plan.scenarios, scenarioList, []),
		runPlanned(context, plan.accounts, accountList, []),
		runPlanned(context, plan.netWorth, netWorth, []),
	])
	return { scenarios, accounts, netWorth: netWorthRead }
}
