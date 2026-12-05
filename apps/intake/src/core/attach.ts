import { isExpired } from "./retention"
import type { SubmissionRow } from "./types"

/** What an attach request does with each receipt, in request order. */
export type AttachPlan = {
	attached: string[]
	gone: string[]
	conflict: string[]
	updates: { id: string; hash: string }[]
}

type Entry = { kind: "gone" } | { kind: "conflict" } | { kind: "attached"; update: boolean }

function classify(row: SubmissionRow | null, hash: string, sub: string, today: string): Entry {
	if (row === null || row.secret_hash !== hash || isExpired(row.expires_on, today)) {
		return { kind: "gone" }
	}
	if (row.owner_sub !== null && row.owner_sub !== sub) return { kind: "conflict" }
	return { kind: "attached", update: row.owner_sub === null }
}

function record(plan: AttachPlan, id: string, hash: string, entry: Entry): void {
	if (entry.kind === "gone") plan.gone.push(id)
	else if (entry.kind === "conflict") plan.conflict.push(id)
	else {
		plan.attached.push(id)
		if (entry.update) plan.updates.push({ id, hash })
	}
}

/**
 * Classifies receipts for attach: a wrong secret or an expired row is gone, a row owned by
 * another account is a conflict, and a row owned by nobody (or this account) is attached.
 */
export function planAttach(
	receipts: readonly { id: string }[],
	rows: readonly (SubmissionRow | null)[],
	hashes: readonly string[],
	sub: string,
	today: string,
): AttachPlan {
	const plan: AttachPlan = { attached: [], gone: [], conflict: [], updates: [] }
	for (const [index, receipt] of receipts.entries()) {
		const hash = hashes[index] ?? ""
		record(plan, receipt.id, hash, classify(rows[index] ?? null, hash, sub, today))
	}
	return plan
}
