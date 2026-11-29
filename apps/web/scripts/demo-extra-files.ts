// The generated files of the Demo's extra reads, or the first failure message (ADRs 0033, 0036).
import type { Snapshot } from "../src/lib/contract"
import type { PlanParams } from "../src/lib/snapshot"
import { demoBreakdownFailure } from "./demo-breakdown"
import { demoPnlMonthsFailure } from "./demo-pnl-months"
import type { DemoExtraPlace } from "./demo-run"

/** Writes the breakdown and P&L files, stopping at the first failure so its label names the broken read. */
export async function demoExtraFailure(
	place: DemoExtraPlace,
	snapshot: Snapshot,
	params: PlanParams,
	breakdownDir?: string,
	pnlDir?: string,
): Promise<string | null> {
	if (breakdownDir !== undefined) {
		const failure = await demoBreakdownFailure(place, snapshot, params, breakdownDir)
		if (failure !== null) return failure
	}
	if (pnlDir !== undefined) {
		const failure = await demoPnlMonthsFailure(place, snapshot, params, pnlDir)
		if (failure !== null) return failure
	}
	return null
}
