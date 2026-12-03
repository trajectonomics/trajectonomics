import { randomUUID } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { z } from "zod"
import type { Env } from "../command"
import { dataDirectory } from "../data-directory"
import { errorCodeOf } from "../error-code"
import { type AppError, fail } from "../errors"
import { fileFailure, notADirectory } from "../store/io-errors"
import { directoryStep } from "../store/io-steps"

/** The file inside the data directory that holds the feedback receipts this CLI saved. */
export const RECEIPTS_FILE: string = "intake-receipts.json"

/** A local calendar date: the day a receipt was saved, never a time. */
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** One receipt exactly as the intake Worker issued it, plus the local day it was saved. */
export type Receipt = {
	id: string
	secret: string
	kind: string
	sentOn: string
	expiresOn: string
}

/** One receipt exactly as the intake Worker issued it, plus the local day it was saved. */
export const receiptSchema: z.ZodType<Receipt> = z.object({
	id: z.string().length(22).describe("The receipt id the service issued."),
	secret: z.string().length(43).describe("The secret that proves the receipt is this caller's."),
	kind: z.string().min(1).max(32).describe("What the receipt covers."),
	sentOn: z.string().regex(DATE).describe("The local date the feedback was sent."),
	expiresOn: z.string().regex(DATE).describe("The last day the service keeps the feedback."),
})

/** The whole file. Unknown keys are dropped, so a newer writer's extra field is not corruption. */
const receiptsFileSchema = z.object({ receipts: z.array(receiptSchema) })

/** The full path of the receipts file, as `feedback list` reports it. */
export function receiptsPath(env: Env): string {
	return join(dataDirectory(env), RECEIPTS_FILE)
}

/** A local calendar date, `YYYY-MM-DD`, from a clock reading. */
export function localDateOf(date: Date = new Date()): string {
	const year = String(date.getFullYear()).padStart(4, "0")
	const month = String(date.getMonth() + 1).padStart(2, "0")
	const day = String(date.getDate()).padStart(2, "0")
	return `${year}-${month}-${day}`
}

function corrupt(path: string): AppError {
	return fail("receipts_corrupt", {
		message: `The saved feedback receipts are not a file this CLI wrote: ${path}`,
		hint: `Move it aside and run "openretire feedback list" to start with none; the service keeps your sent feedback either way.`,
		details: { path },
	})
}

/**
 * Every saved receipt, newest first as the file keeps them. A missing file is an empty list; a
 * file this CLI did not write is a typed failure, never a crash (cli ADR-0093).
 */
export function readReceipts(env: Env): Receipt[] | AppError {
	const path = receiptsPath(env)
	if (!existsSync(path)) return []
	let raw: string
	try {
		raw = readFileSync(path, "utf8")
	} catch (error) {
		if (errorCodeOf(error) === "ENOTDIR") return notADirectory(path)
		const failure = fileFailure(path, error)
		if (failure !== undefined) return failure
		throw error
	}
	let json: unknown
	try {
		json = JSON.parse(raw)
	} catch {
		return corrupt(path)
	}
	const parsed = receiptsFileSchema.safeParse(json)
	return parsed.success ? parsed.data.receipts : corrupt(path)
}

/**
 * Writes the file atomically: a temporary file beside it, then a rename, both readable only by
 * the owner. A filesystem failure comes back as the typed failure the rest of the CLI uses.
 */
export function writeReceipts(env: Env, receipts: readonly Receipt[]): AppError | undefined {
	const path = receiptsPath(env)
	const temporary = join(dataDirectory(env), `.${RECEIPTS_FILE}.${randomUUID()}.tmp`)
	const text = `${JSON.stringify({ receipts }, null, "\t")}\n`
	const written = directoryStep(dataDirectory(env), () => {
		mkdirSync(dataDirectory(env), { recursive: true, mode: 0o700 })
		writeFileSync(temporary, text, { mode: 0o600 })
		renameSync(temporary, path)
	})
	if (written === undefined) return undefined
	try {
		unlinkSync(temporary)
	} catch {
		// The rename did not happen, or the temporary file is already gone: nothing to clean up.
	}
	return written
}

/** Adds one receipt at the front, replacing any entry with the same id. */
export function addReceipt(env: Env, receipt: Receipt): AppError | undefined {
	const receipts = readReceipts(env)
	if (!Array.isArray(receipts)) return receipts
	return writeReceipts(env, [receipt, ...receipts.filter((entry) => entry.id !== receipt.id)])
}

/** Removes one receipt by id; an id that is not saved leaves the file untouched. */
export function removeReceipt(env: Env, id: string): AppError | undefined {
	const receipts = readReceipts(env)
	if (!Array.isArray(receipts)) return receipts
	if (!receipts.some((entry) => entry.id === id)) return undefined
	return writeReceipts(
		env,
		receipts.filter((entry) => entry.id !== id),
	)
}
