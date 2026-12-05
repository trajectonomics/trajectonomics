import type { D1Database } from "@cloudflare/workers-types"
import { receiptHashInput } from "../core/receipt"
import { isExpired } from "../core/retention"
import type { SubmissionRow } from "../core/types"
import { findMany } from "../db/submissions"
import { sha256Hex } from "../store/hash"

/** One receipt as a client sends it. */
export type ReceiptInput = { id: string; secret: string }

/** The SHA-256 of each receipt secret, in request order. */
export async function hashSecrets(receipts: readonly ReceiptInput[]): Promise<string[]> {
	return Promise.all(receipts.map((receipt) => sha256Hex(receiptHashInput(receipt.secret))))
}

/** The row a receipt still owns, or null when the id or secret is wrong or the row has expired. */
export function heldRow(
	row: SubmissionRow | null,
	hash: string,
	today: string,
): SubmissionRow | null {
	if (row === null || row.secret_hash !== hash || isExpired(row.expires_on, today)) return null
	return row
}

/** The rows the receipts still own, in request order; null marks a receipt that answers `gone`. */
export async function heldRows(
	db: D1Database,
	receipts: readonly ReceiptInput[],
	today: string,
): Promise<(SubmissionRow | null)[]> {
	const rows = await findMany(
		db,
		receipts.map((receipt) => receipt.id),
	)
	const hashes = await hashSecrets(receipts)
	return receipts.map((_, index) => heldRow(rows[index] ?? null, hashes[index] ?? "", today))
}
