import type { Snapshot } from "../src/lib/contract"
import type { LedgerRoute, Refusal } from "../src/lib/edit/guard"
import { refuseLedger } from "../src/lib/edit/guard"
import { ledgerState } from "../src/lib/snapshot"
import { refused } from "./serve-edit-answer"
import type { SnapshotRun } from "./snapshot-run"

/** The held Snapshot, the guarded route and the read that may find a ledger made since the last Snapshot. */
export type LedgerGate = {
	held: Snapshot | null
	route: LedgerRoute
	editKind?: string
	refresh: () => Promise<SnapshotRun>
}

/** Refuses a guarded route while the ledger is absent, reading it again first in case it now exists. */
export async function ledgerDenial(gate: LedgerGate): Promise<Response | null> {
	let held = gate.held
	if (gate.editKind !== "create-ledger" && held !== null && ledgerState(held) === "missing") {
		const run = await gate.refresh()
		if (run.ok) held = run.snapshot
	}
	const refusal: Refusal | null = refuseLedger(
		held === null ? "present" : ledgerState(held),
		gate.route,
		gate.editKind,
	)
	return refusal === null ? null : refused(refusal.status, refusal.code, refusal.message)
}
