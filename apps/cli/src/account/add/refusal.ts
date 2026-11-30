import { type AppError, fail } from "../../errors"

type Refusal = { path: string | undefined; message: string; hint: string | undefined }

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}

function firstRefusal(error: AppError): Refusal | undefined {
	const details = error.body.details
	const rows = isRecord(details) && Array.isArray(details["values"]) ? details["values"] : []
	const first = rows[0]
	if (!isRecord(first) || !isRecord(first["reason"])) return undefined
	const reason = first["reason"]
	if (typeof reason["message"] !== "string") return undefined
	const path = typeof reason["path"] === "string" ? reason["path"] : error.body.path
	const message =
		path === undefined ? reason["message"] : reason["message"].replace(`${path}: `, "")
	return { path, message, hint: typeof reason["hint"] === "string" ? reason["hint"] : undefined }
}

/** The hint `account value`'s batch states, which names its own `document.values.N`, never left as it is. */
function hintOf(error: AppError, refusal: Refusal | undefined): string {
	if (refusal === undefined) return `Fix ${error.body.path ?? "the document"} first.`
	const head = `Fix ${refusal.path ?? "the document"} first: ${refusal.message}.`
	return refusal.hint === undefined ? head : `${head} ${refusal.hint}`
}

/**
 * The batch valuation's blanket hint is replaced by the refused row's own sentence, which names the
 * document's own field. For a negative liability it says a debt is the positive amount still owed (ADR-0072).
 */
export function rehint(error: AppError): AppError {
	const refusal = firstRefusal(error)
	if (refusal === undefined && !(error.body.hint ?? "").includes("document.values.")) return error
	return fail(error.body.code, {
		message: error.body.message,
		...(error.body.path === undefined ? {} : { path: error.body.path }),
		hint: hintOf(error, refusal),
		...(error.body.details === undefined ? {} : { details: error.body.details }),
		cause: error,
	})
}
