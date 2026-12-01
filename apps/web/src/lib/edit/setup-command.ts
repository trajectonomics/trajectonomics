/**
 * The `traj` calls one `save-setup` runs, in order (design I and H §4): the template read; on a create the plan dry and
 * real, the household dry and real and the tax dry and real, then `scenario main`; on an update the stripped household,
 * then the plan dry and real with `--if-hash`, the full household dry and real, the tax dry and real, and `main` when the
 * plan is not main yet. Pure; `setup-command.test.ts` pins every argv.
 */
import type { HouseholdDocument, ScenarioDocument } from "../contract"
import type { WriteCommand } from "./command"
import type { SetupEdit } from "./setup-edit"
import { strippedHousehold } from "./setup-household"
import { setupTaxCommands } from "./setup-tax-argv"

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

/**
 * The write that saves the household: the household on stdin, dry first. The stripped write on an update carries the
 * Snapshot's `householdHash`, so a terminal change since is refused before anything is written; the full household
 * after it carries none, because this save wrote the household a moment earlier.
 */
export function setupHouseholdCommand(
	body: SetupEdit,
	household: HouseholdDocument,
	dryRun: boolean,
	householdHash: string | null = null,
): WriteCommand {
	const hash = householdHash === null ? [] : ["--if-hash", householdHash]
	return {
		argv: [
			"scenario",
			"household",
			body.plan,
			"--file",
			"-",
			...hash,
			...dryRunFlags(dryRun),
			"--json",
		],
		stdin: JSON.stringify(household),
	}
}

/** The write that marks the plan main, which a create runs and an update runs until the plan is main. */
export function setupMainCommand(body: SetupEdit): string[] {
	return ["scenario", "main", body.plan, "--json"]
}

/**
 * One save's calls, in order (design I). The body's `expect.contentHash` is the one source of the plan's state: null is
 * a create, a hash is an update guarded by `--if-hash`. `isMain` is whether the held Snapshot names the plan main.
 */
export function setupCommands(
	body: SetupEdit,
	document: ScenarioDocument,
	household: HouseholdDocument,
	isMain: boolean,
): WriteCommand[] {
	const contentHash = body.expect.contentHash
	if (contentHash === null) {
		return [
			{ argv: setupTemplateRead(body) },
			setupApplyCommand(body, document, null, true),
			setupApplyCommand(body, document, null, false),
			setupHouseholdCommand(body, household, true),
			setupHouseholdCommand(body, household, false),
			...setupTaxCommands(body),
			{ argv: setupMainCommand(body) },
		]
	}
	const steps: WriteCommand[] = [
		{ argv: setupTemplateRead(body) },
		setupHouseholdCommand(body, strippedHousehold(body), false, body.expect.householdHash),
		setupApplyCommand(body, document, contentHash, true),
		setupApplyCommand(body, document, contentHash, false),
		setupHouseholdCommand(body, household, true),
		setupHouseholdCommand(body, household, false),
		...setupTaxCommands(body),
	]
	if (!isMain) steps.push({ argv: setupMainCommand(body) })
	return steps
}

/** The flag a dry run carries, or none. */
function dryRunFlags(dryRun: boolean): string[] {
	return dryRun ? ["--dry-run"] : []
}
