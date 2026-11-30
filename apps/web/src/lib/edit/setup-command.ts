/**
 * The `traj` calls one `save-setup` runs, in order (design E): the template read, the apply dry and real, the
 * household dry and real, and `scenario main` only when the save creates the plan. A plan that exists names the content
 * hash the page read, so a terminal change in between is refused; the household names none, because this Edit wrote the
 * document a moment earlier. Pure; `setup-command.test.ts` pins every argv.
 */
import type { HouseholdDocument, ScenarioDocument } from "../contract"
import type { WriteCommand } from "./command"
import type { SetupEdit } from "./setup-edit"

/** The read of the template the answers apply to. */
export function setupTemplateRead(body: SetupEdit): string[] {
	return ["scenario", "apply", "--template", "--as-of", body.asOf, "--decimal", "--json"]
}

/** The write that saves the plan: the document on stdin, dry first. */
export function setupApplyCommand(
	body: SetupEdit,
	document: ScenarioDocument,
	dryRun: boolean,
): WriteCommand {
	const hash = body.expect.contentHash === null ? [] : ["--if-hash", body.expect.contentHash]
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

/** The write that marks the plan main, which only a save that created the plan runs. */
export function setupMainCommand(body: SetupEdit): string[] {
	return ["scenario", "main", body.plan, "--json"]
}

/** One save's calls, in order: the template read, the plan, the household and, on create, the main plan. */
export function setupCommands(
	body: SetupEdit,
	document: ScenarioDocument,
	household: HouseholdDocument,
): WriteCommand[] {
	const steps: WriteCommand[] = [
		{ argv: setupTemplateRead(body) },
		setupApplyCommand(body, document, true),
		setupApplyCommand(body, document, false),
		setupHouseholdCommand(body, household, true),
		setupHouseholdCommand(body, household, false),
	]
	if (body.expect.contentHash === null) steps.push({ argv: setupMainCommand(body) })
	return steps
}

/** The flag a dry run carries, or none. */
function dryRunFlags(dryRun: boolean): string[] {
	return dryRun ? ["--dry-run"] : []
}
