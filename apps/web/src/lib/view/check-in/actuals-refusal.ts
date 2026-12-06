/** Where a refused import's rows go: back to the category the person typed, or to the month as a whole. */
import { z } from "zod"
import type { ErrorBody } from "../../contract"
import { actualsFailureWords } from "../../edit/failure"
import { sentence } from "../record-values/refusal"
import type { ActualsProblems, SentEntry } from "./actuals-types"

const refusedRows = z.object({
	rows: z.array(
		z.object({
			line: z.number().int(),
			reason: z.object({
				code: z.string(),
				message: z.string(),
				hint: z.string().optional(),
			}),
		}),
	),
})

/** A refused row's words. A repeated reference has its own sentence, naming the category to amend. */
function rowWords(code: string, message: string, hint: string | undefined, name: string): string {
	if (code === "external_ref_conflict") {
		return `This month already has an entry for ${name}. Change it with openretire tx amend.`
	}
	return sentence(message, hint)
}

/**
 * The CLI numbers its CSV lines from 2, so `line - 2` is the place of the entry in the batch that was sent.
 * The server's own codes have no rows: they name the month, not one category. Nothing was written.
 */
export function actualsRefusal(
	error: ErrorBody | null,
	sent: readonly SentEntry[],
): ActualsProblems {
	if (error === null) return { rows: {} }
	const listed = refusedRows.safeParse(error.details)
	if (listed.success) {
		const rows: Record<string, string> = {}
		for (const { line, reason } of listed.data.rows) {
			const entry = sent[line - 2]
			if (entry === undefined) continue
			rows[entry.id] = rowWords(reason.code, reason.message, reason.hint, entry.name)
		}
		if (Object.keys(rows).length > 0) return { rows }
	}
	return { rows: {}, general: actualsFailureWords(error.code) ?? "Nothing was saved." }
}
