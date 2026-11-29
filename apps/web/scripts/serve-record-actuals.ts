// The `record-actuals` Edit's run: one month's income and spending posted through `traj tx import -`
// ([ADR 0041](../docs/adr/0041-record-actuals-posts-a-months-income-and-spending-through-tx-import.md)).
// Every check against the held Snapshot answers 400 before traj runs; a refusal by traj is data with 200.
import type { AccountList, Snapshot } from "../src/lib/contract"
import { importResult } from "../src/lib/contract"
import { writeCommand } from "../src/lib/edit/edit"
import type { RecordActualsEdit } from "../src/lib/edit/record-actuals"
import { parseDate } from "../src/lib/snapshot/dates"
import { type RunContext, runTraj } from "./run-traj"
import { answerPreviewImport, failure } from "./serve-edit-answer"
import { answerWritten } from "./serve-snapshot-answer"
import type { SnapshotRun } from "./snapshot-run"

/** An account of the chart the held Snapshot read. */
type Account = AccountList["accounts"][number]

/** What the run needs: how to run traj, the Snapshot the page reads, and how to read it after the write. */
export type RecordActualsRun = {
	traj: RunContext
	held: Snapshot | null
	refresh: () => Promise<SnapshotRun>
}

/** A refusal before anything runs: its own code, and the sentence a person reads. */
function refused(code: string, message: string): Response {
	return failure(400, { code, exitCode: 1, message })
}

/** Runs one traj import, dry or real, decoded as the import's own result. */
function write(run: RecordActualsRun, edit: RecordActualsEdit, dryRun: boolean) {
	const command = writeCommand(edit, dryRun)
	return runTraj(run.traj, command.argv, importResult, command.stdin)
}

const hasUnknown = (edit: RecordActualsEdit, byId: Map<string, Account>): boolean =>
	edit.entries.some((entry) => !byId.has(entry.account))

const hasWrongSide = (edit: RecordActualsEdit, byId: Map<string, Account>): boolean =>
	edit.entries.some((entry) => byId.get(entry.account)?.type !== entry.side)

const hasWrongCurrency = (
	edit: RecordActualsEdit,
	byId: Map<string, Account>,
	currency: string,
): boolean => edit.entries.some((entry) => byId.get(entry.account)?.currency !== currency)

/** Count against must be an open leaf asset: no child sits under it, and it is not archived. */
const isOpenLeafAsset = (account: Account, parents: Set<string>): boolean =>
	account.type === "asset" && account.archivedAt === null && !parents.has(account.id)

/** The date must be a real day in the As-of month, and not after the As-of. */
const dateWrong = (date: string, asOf: string): boolean =>
	parseDate(date) === null || date.slice(0, 7) !== asOf.slice(0, 7) || date > asOf

/** The chart and the Count against account, or the refusal that stops the Edit before traj runs. */
type Checked = { chart: Account[]; byId: Map<string, Account>; against: Account }

function checkChart(run: RecordActualsRun, edit: RecordActualsEdit): Checked | Response {
	const read = run.held?.reads.accounts
	if (read === undefined || !read.ok)
		return refused(
			"no_accounts",
			"The Dashboard has no chart of accounts to check these entries against.",
		)
	const chart = read.data.accounts
	const byId = new Map<string, Account>(chart.map((account) => [account.id, account]))
	const against = byId.get(edit.against)
	if (against === undefined || hasUnknown(edit, byId))
		return refused(
			"unknown_account",
			"The Edit names an account the Dashboard's Snapshot does not hold.",
		)
	return { chart, byId, against }
}

/**
 * Runs the Edit. The chart of accounts, Count against, each entry's side and currency and the date are all
 * checked against the held Snapshot before traj runs. A refusal by traj is answered as data, and a preview
 * stops after the dry run and answers the import's rows: nothing is written.
 */
export async function recordActuals(
	run: RecordActualsRun,
	edit: RecordActualsEdit,
): Promise<Response> {
	const checked = checkChart(run, edit)
	if (checked instanceof Response) return checked
	const { chart, byId, against } = checked
	const parents = new Set(
		chart.map((account) => account.parentId).filter((id): id is string => id !== null),
	)
	if (!isOpenLeafAsset(against, parents)) {
		return refused("bad_against", "Count against must be an open leaf asset account.")
	}
	if (hasWrongSide(edit, byId)) {
		return refused("wrong_side", "An entry's side does not match its account's type.")
	}
	if (hasWrongCurrency(edit, byId, against.currency)) {
		return refused("currency_mismatch", "An entry's currency differs from Count against's.")
	}
	if (dateWrong(edit.date, run.held?.params.asOf ?? "")) {
		return refused("bad_date", "The date must be a real day in the As-of month.")
	}
	const dry = await write(run, edit, true)
	if (!dry.ok) return failure(200, dry.error)
	if (edit.preview) return answerPreviewImport(dry.data)
	const real = await write(run, edit, false)
	if (!real.ok) return failure(200, real.error)
	return answerWritten(await run.refresh(), { imported: real.data })
}
