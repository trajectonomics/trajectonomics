import type { Snapshot } from "../src/lib/contract"
import type { LedgerRoute, Refusal } from "../src/lib/edit/guard"
import { refuseLedger } from "../src/lib/edit/guard"
import { ledgerState } from "../src/lib/snapshot"
import { refused } from "./serve-edit-answer"

export type LedgerGate = {
	held: Snapshot | null
	route: LedgerRoute
	editKind?: string
}

export function ledgerDenial(gate: LedgerGate): Response | null {
	const refusal: Refusal | null = refuseLedger(
		gate.held === null ? "present" : ledgerState(gate.held),
		gate.route,
		gate.editKind,
	)
	return refusal === null ? null : refused(refusal.status, refusal.code, refusal.message)
}
