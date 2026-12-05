import { z } from "zod"
import { type AppError, fail, isAppError } from "../errors"
import { type IntakeTarget, postJson } from "./post"
import type { FeedbackBody } from "./prepare"

/** The local date a receipt's expiry is written as. */
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** What POST /v1/feedback answers: the receipt, whose secret only the local file keeps. */
export type FeedbackReceipt = {
	id: string
	secret: string
	kind: string
	expiresOn: string
}

/** What POST /v1/feedback answers: the receipt, whose secret only the local file keeps. */
export const feedbackReceiptSchema: z.ZodType<FeedbackReceipt> = z.object({
	id: z.string().length(22),
	secret: z.string().length(43),
	kind: z.string().min(1).max(32),
	expiresOn: z.string().regex(DATE),
})

/** The one receipt a `delete` call names. */
export type SavedSecret = { id: string; secret: string }

/** The state one saved receipt is in, as `feedback list` states it. */
export type ReceiptState = "held" | "gone" | "unknown"

const statusRowSchema = z.object({ id: z.string(), state: z.string() })

const statusResponseSchema = z.object({ receipts: z.array(statusRowSchema) })

const deleteResponseSchema = z.object({ deleted: z.array(z.string()), gone: z.array(z.string()) })

const STATUS_BATCH = 100

/** Sends one feedback body and returns the receipt the service issued. */
export function postFeedback(
	target: IntakeTarget,
	body: FeedbackBody,
	fetcher: typeof fetch = fetch,
): Promise<FeedbackReceipt | AppError> {
	return postJson(target, "/v1/feedback", body, feedbackReceiptSchema, fetcher)
}

/**
 * The state of one saved receipt from the service's rows. A row this CLI does not recognise, or
 * no row at all, is unknown; the service's contract has held and gone (intake ADR-0001).
 */
export function stateOf(id: string, rows: readonly { id: string; state: string }[]): ReceiptState {
	const row = rows.find((entry) => entry.id === id)
	if (row?.state === "held") return "held"
	if (row?.state === "gone") return "gone"
	return "unknown"
}

/** One status request per hundred receipts, merged; the Worker refuses an empty list. */
export async function statusRows(
	target: IntakeTarget,
	receipts: readonly SavedSecret[],
	fetcher: typeof fetch = fetch,
): Promise<{ id: string; state: string }[] | AppError> {
	const rows: { id: string; state: string }[] = []
	for (let start = 0; start < receipts.length; start += STATUS_BATCH) {
		// Only the id and the secret leave: the Worker's schema is closed, and a saved receipt
		// carries more (kind, dates).
		const batch = receipts
			.slice(start, start + STATUS_BATCH)
			.map(({ id, secret }) => ({ id, secret }))
		const answer = await postJson(
			target,
			"/v1/receipts/status",
			{ receipts: batch },
			statusResponseSchema,
			fetcher,
		)
		if (isAppError(answer)) return answer
		rows.push(...answer.receipts)
	}
	return rows
}

/** Deletes the named receipts, splitting the same way status does. */
export async function deleteReceipts(
	target: IntakeTarget,
	receipts: readonly SavedSecret[],
	fetcher: typeof fetch = fetch,
): Promise<{ deleted: string[]; gone: string[] } | AppError> {
	const deleted: string[] = []
	const gone: string[] = []
	for (let start = 0; start < receipts.length; start += STATUS_BATCH) {
		const batch = receipts
			.slice(start, start + STATUS_BATCH)
			.map(({ id, secret }) => ({ id, secret }))
		const answer = await postJson(
			target,
			"/v1/receipts/delete",
			{ receipts: batch },
			deleteResponseSchema,
			fetcher,
		)
		if (isAppError(answer)) return answer
		deleted.push(...answer.deleted)
		gone.push(...answer.gone)
	}
	return { deleted, gone }
}

/** The failure a delete answers when the service neither deleted nor forgot the receipt. */
export function notRemoved(id: string): AppError {
	return fail("intake_failed", {
		message: `The intake service answered neither deleted nor gone for receipt ${id}.`,
		hint: "Retry later; the saved receipt is kept.",
	})
}
