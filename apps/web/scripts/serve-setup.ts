// The setup's run: one Edit that saves the plan from the answers, then its household and its tax, in the order design
// I states ([web ADR 0053](../docs/adr/0053-the-first-run-is-a-full-page-six-step-setup.md)). A create writes the plan,
// its household and its tax, then marks main; an update clears the stored anchors first, then rewrites the plan, its
// household and its tax. A refusal stops the save where it is, and the next save completes it.
import { z } from "zod"
import {
	type ErrorBody,
	type ScenarioList,
	type ScenarioShow,
	scenarioList,
	scenarioShow,
} from "../src/lib/contract"
import type { WriteCommand } from "../src/lib/edit/command"
import { setupCommands, setupTemplateRead } from "../src/lib/edit/setup-command"
import { setupDocument } from "../src/lib/edit/setup-document"
import type { SetupEdit } from "../src/lib/edit/setup-edit"
import { setupHousehold } from "../src/lib/edit/setup-household"
import { halfMadeSetupOf, SETUP_PLAN_NAME, setupPlanOf } from "../src/lib/view/start/setup"
import { START_WORDS } from "../src/lib/view/start/words"
import { droppedOf, type EditRun, nameTaken, wasCreated } from "./edit-run"
import { type RunContext, runTraj } from "./run-traj"
import { type ChainSeed, leftOf, type SaveLeft, seedOf } from "./serve-setup-resume"

/** The server code of a save on a ledger whose main plan is not the setup's own (design E). */
export const SETUP_NOT_SETUP_PLAN = "setup_not_setup_plan"

/** The refusal of a save on a ledger whose main plan is a CLI plan. */
const NOT_SETUP_PLAN: ErrorBody = {
	code: SETUP_NOT_SETUP_PLAN,
	exitCode: 2,
	message: `${START_WORDS.madeInTraj} ${START_WORDS.changeOnPlan}`,
}

/**
 * Whether the ledger may take a save: no plan yet, the setup plan, or the one a refused save left (design I). The
 * save writes only "My plan", the name the gate tells the setup's plan by.
 */
function setupLedger(
	plans: ScenarioList["scenarios"],
	shown: ScenarioShow["scenario"] | null,
): boolean {
	if (setupPlanOf(plans, shown) !== null || halfMadeSetupOf(plans, shown)) return true
	return plans.length === 0
}

/** What the save reads fresh before it decides: every plan, and "My plan"'s own data when the list holds it. */
type LedgerRead =
	| {
			readonly ok: true
			readonly plans: ScenarioList["scenarios"]
			readonly shown: ScenarioShow["scenario"] | null
	  }
	| { readonly ok: false; readonly error: ErrorBody }

/**
 * Reads the ledger fresh at the start of a save, so a stale held Snapshot cannot let a create take main from a plan a
 * terminal made since. A failed read answers its own error, never "made in traj".
 */
async function readLedger(context: RunContext): Promise<LedgerRead> {
	const list = await runTraj(context, ["scenario", "list", "--json"], scenarioList)
	if (!list.ok) return list
	const plans = list.data.scenarios
	if (!plans.some((plan) => plan.name === SETUP_PLAN_NAME)) return { ok: true, plans, shown: null }
	const shown = await runTraj(
		context,
		["scenario", "show", "--decimal", "--json", "--", SETUP_PLAN_NAME],
		scenarioShow,
	)
	return shown.ok ? { ok: true, plans, shown: shown.data.scenario } : shown
}

/** Whether a command is the plan's own apply, whose real answer states what the save replaced. */
function isApply(command: WriteCommand): boolean {
	return command.argv[1] === "apply" && command.stdin !== undefined
}

/** The write the save must create on a create, so a plan made since the read is a taken name, as a guided plan's is. */
function refusedCreate(edit: SetupEdit, command: WriteCommand, data: unknown): ErrorBody | null {
	if (!isApply(command) || !command.argv.includes("--dry-run")) return null
	if (edit.expect.contentHash === null && !wasCreated(data)) return nameTaken(edit.plan)
	return null
}

/**
 * What the ordered writes came to: the real apply's answer, or the first refusal and the state the real writes left
 * (null when none landed).
 */
type Written =
	| { readonly ok: true; readonly applied: unknown }
	| { readonly ok: false; readonly error: ErrorBody; readonly written: SaveLeft | null }

/** Runs every write after the template read, stopping at the first refusal, and keeps the real apply's answer. */
async function runCommands(
	context: RunContext,
	edit: SetupEdit,
	commands: readonly WriteCommand[],
	seed: ChainSeed,
): Promise<Written> {
	let applied: unknown
	let left: SaveLeft | null = null
	for (const command of commands) {
		const run = await runTraj(context, command.argv, z.unknown(), command.stdin)
		if (!run.ok) return { ok: false, error: run.error, written: left }
		const refused = refusedCreate(edit, command, run.data)
		if (refused !== null) return { ok: false, error: refused, written: left }
		// The template read is not among these, and a dry run writes nothing, so only a real write records its state.
		if (!command.argv.includes("--dry-run")) left = leftOf(left, run.data, seed)
		if (isApply(command) && !command.argv.includes("--dry-run")) applied = run.data
	}
	return { ok: true, applied }
}

/** Runs one `save-setup`: the fresh ledger read, the template read, the built plan and household, and each write. */
export async function runSetupEdit(context: RunContext, edit: SetupEdit): Promise<EditRun> {
	if (edit.plan !== SETUP_PLAN_NAME) return { ok: false, error: NOT_SETUP_PLAN, guarded: true }
	const ledger = await readLedger(context)
	if (!ledger.ok) return { ok: false, error: ledger.error, guarded: true }
	if (!setupLedger(ledger.plans, ledger.shown)) {
		return { ok: false, error: NOT_SETUP_PLAN, guarded: true }
	}
	const template = await runTraj(context, setupTemplateRead(edit), z.string())
	if (!template.ok) return { ok: false, error: template.error }
	const built = setupDocument(template.data, edit)
	if (!built.ok) return { ok: false, error: built.error }
	const isMain = ledger.plans.some((plan) => plan.name === edit.plan && plan.main === true)
	const commands = setupCommands(edit, built.document, setupHousehold(edit), isMain)
	const written = await runCommands(context, edit, commands.slice(1), seedOf(ledger.shown))
	if (!written.ok) return { ok: false, error: written.error, written: written.written }
	const replaced = edit.expect.contentHash === null && !wasCreated(written.applied)
	return { ok: true, replaced, ...droppedOf(written.applied) }
}
