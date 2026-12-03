import type { Env } from "../command"
import { type AppError, fail, isAppError } from "../errors"
import { addReceipt, type Receipt, readReceipts, writeReceipts } from "./receipts"

/** A local calendar date, `YYYY-MM-DD`, from a clock reading. */
export function localDateOf(date: Date = new Date()): string {
	const year = String(date.getFullYear()).padStart(4, "0")
	const month = String(date.getMonth() + 1).padStart(2, "0")
	const day = String(date.getDate()).padStart(2, "0")
	return `${year}-${month}-${day}`
}

/**
 * Proves the receipts file can be read and written before anything is sent: a secret the CLI
 * cannot save is a feedback the person can never delete.
 */
export function checkReceiptsWritable(env: Env): AppError | undefined {
	const existing = readReceipts(env)
	if (isAppError(existing)) return existing
	return writeReceipts(env, existing)
}

/**
 * Saves a receipt the service just issued. A failure says the feedback was sent, so the person
 * does not send it twice.
 */
export function keepReceipt(env: Env, receipt: Receipt): AppError | undefined {
	const saved = addReceipt(env, receipt)
	if (saved === undefined) return undefined
	return fail("receipt_unsaved", {
		message: `The feedback was sent (receipt ${receipt.id}), but its receipt could not be saved: ${saved.body.message}`,
		hint: "Do not send it again. The service deletes it after 180 days at most.",
		details: { id: receipt.id },
	})
}
