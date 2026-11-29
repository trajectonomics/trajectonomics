/**
 * What the shell's navigation needs from the Snapshot and the address (web ADR 0033). Pure: all inputs come from
 * the caller, so the root layout stays a thin shell over the view models.
 */
import { editsShown } from "../../edit/shown"
import { hasCashflow } from "../cashflow/cashflow"
import { hasMilestones, projectionRead } from "../milestones/milestones"
import { chooseScenario, projectedRows, scenarioNames } from "../plan"
import { documentRead } from "../plan-items/document"
import type { SnapshotState } from "../state"

/** The plan rows, the chosen Scenario and which pages the Snapshot can offer. */
export interface ShellNav {
	readonly names: readonly string[]
	readonly selected: string
	readonly rows: ReturnType<typeof projectedRows>
	readonly editable: boolean
	readonly planDocument: boolean
	readonly milestones: boolean
	readonly cashflow: boolean
}

/** Builds the shell's navigation state: every page list is a view of the Snapshot and the address. */
export function shellNav(
	snapshot: SnapshotState,
	scenario: string,
	search: string,
	token: string | null,
): ShellNav {
	const names = scenarioNames(snapshot)
	const selected = chooseScenario(names, scenario) ?? ""
	return {
		names,
		selected,
		rows: projectedRows(snapshot),
		editable: editsShown(token, search),
		planDocument: documentRead(snapshot, selected) !== undefined,
		milestones: hasMilestones(projectionRead(snapshot, selected)),
		cashflow: hasCashflow(projectionRead(snapshot, selected)),
	}
}
