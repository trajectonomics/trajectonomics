/**
 * The `traj` calls one `save-setup` runs, in order (design I): the template read; on a create the plan dry and real,
 * then the household dry and real and `scenario main`; on an update the stripped household, then the plan dry and
 * real with `--if-hash`, then the full household dry and real, and `main` when the plan is not main yet. Pure;
 * `setup-command.test.ts` pins every argv.
 */
import type { HouseholdDocument, ScenarioDocument } from "../contract"
import type { WriteCommand } from "./command"
import type { SetupEdit } from "./setup-edit"
import { strippedHousehold } from "./setup-household"

/** What the Snapshot says of the plan a save writes: whether it exists, whether it is main, and the hash it read. */
export type SetupPlanState =
	| { readonly exists: false; readonly isMain: boolean; readonly contentHash: null }
	| { readonly exists: true; readonly isMain: boolean; readonly contentHash: string }

/** The read of the template the answers apply to. */
export function setupTemplateRead(body: SetupEdit): string[] {
	return ["scenario", "apply", "--template", "--as-of", body.asOf, "--decimal", "--json"]
}

/** The write that saves the plan: the document on stdin, dry first, and the Snapshot's hash on an update. */
export function setupApplyCommand(
	body: SetupEdit,
	document: ScenarioDocument,
	contentHash: string | null,
	dryRun: boolean,
): WriteCommand {
	const hash = contentHash === null ? [] : ["--if-hash", contentHash]
	return {
		argv: [
			"scenario",
			"apply",
			body.plan,
			"--file",
			"-",
			"--decimal",
			...hash,
			...dryRunFlags(dryRun),
			"--json",
		],
		stdin: JSON.stringify(document),
	}
}

/** The write that saves the household: the household on stdin, dry first, and no hash. */
export function setupHouseholdCommand(
	body: SetupEdit,
	household: HouseholdDocument,
	dryRun: boolean,
): WriteCommand {
	return {
		argv: ["scenario", "household", body.plan, "--file", "-", ...dryRunFlags(dryRun), "--json"],
		stdin: JSON.stringify(household),
	}
}

/** The write that marks the plan main, which a create runs and an update runs until the plan is main. */
export function setupMainCommand(body: SetupEdit): string[] {
	return ["scenario", "main", body.plan, "--json"]
}

/** One save's calls, in order (design I). */
export function setupCommands(
	body: SetupEdit,
	document: ScenarioDocument,
	household: HouseholdDocument,
	state: SetupPlanState,
): WriteCommand[] {
	if (!state.exists) {
		return [
			{ argv: setupTemplateRead(body) },
			setupApplyCommand(body, document, null, true),
			setupApplyCommand(body, document, null, false),
			setupHouseholdCommand(body, household, true),
			setupHouseholdCommand(body, household, false),
			{ argv: setupMainCommand(body) },
		]
	}
	const steps: WriteCommand[] = [
		{ argv: setupTemplateRead(body) },
		setupHouseholdCommand(body, strippedHousehold(body), false),
		setupApplyCommand(body, document, state.contentHash, true),
		setupApplyCommand(body, document, state.contentHash, false),
		setupHouseholdCommand(body, household, true),
		setupHouseholdCommand(body, household, false),
	]
	if (!state.isMain) steps.push({ argv: setupMainCommand(body) })
	return steps
}

/** The flag a dry run carries, or none. */
function dryRunFlags(dryRun: boolean): string[] {
	return dryRun ? ["--dry-run"] : []
}
