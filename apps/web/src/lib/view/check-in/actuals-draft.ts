/** The Edit a typed month makes: no arithmetic, only the schema's string rule and the Snapshot's As-of. */
import {
	isActualAmount,
	RECORD_ACTUALS_MAX_ENTRIES,
	type RecordActualsEdit,
} from "../../edit/record-actuals"
import type {
	ActualsBuilt,
	ActualsDraft,
	ActualsProblems,
	ActualsSheet,
	SentEntry,
} from "./actuals-types"

interface Collected {
	readonly entries: RecordActualsEdit["entries"]
	readonly sent: SentEntry[]
	readonly rows: Record<string, string>
	readonly typed: number
}

/** Blank rows are skipped; a typed amount must follow the rule `traj` reads. */
function entriesOf(draft: ActualsDraft, sheet: ActualsSheet): Collected {
	const entries: RecordActualsEdit["entries"] = []
	const sent: SentEntry[] = []
	const rows: Record<string, string> = {}
	let typed = 0
	for (const row of sheet.groups.flatMap((group) => group.rows)) {
		const amount = (draft.amounts[row.id] ?? "").trim()
		if (amount === "") continue
		typed += 1
		if (!isActualAmount(amount)) {
			rows[row.id] = "Enter an amount such as 120.50."
			continue
		}
		entries.push({ account: row.id, side: row.side, amount })
		sent.push({ id: row.id, name: row.name, side: row.side })
	}
	return { entries, sent, rows, typed }
}

/** The Edit, or what stops it. The date is the As-of, so no clock is read. */
export function actualsOf(draft: ActualsDraft, sheet: ActualsSheet): ActualsBuilt {
	const chosen = sheet.against.find((choice) => choice.id === draft.against)
	const built = entriesOf(draft, sheet)
	const problems: { -readonly [K in keyof ActualsProblems]: ActualsProblems[K] } = {
		rows: built.rows,
	}
	if (chosen === undefined) problems.general = "Add an account to post against first."
	if (built.typed === 0) problems.general ??= "Type an amount for at least one category."
	if (built.entries.length > RECORD_ACTUALS_MAX_ENTRIES) {
		problems.general = `Enter at most ${RECORD_ACTUALS_MAX_ENTRIES} categories.`
	}
	if (
		chosen === undefined ||
		Object.keys(built.rows).length > 0 ||
		problems.general !== undefined
	) {
		return { ok: false, problems }
	}
	return {
		ok: true,
		edit: { kind: "record-actuals", against: chosen.id, date: sheet.asOf, entries: built.entries },
		sent: built.sent,
	}
}
