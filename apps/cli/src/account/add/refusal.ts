import { type AppError, fail } from "../../errors"

type Refusal = { path: string | undefined; message: string; hint: string }

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}

function firstRefusal(error: AppError): Refusal | undefined {
	const details = error.body.details
	const rows = isRecord(details) && Array.isArray(details["values"]) ? details["values"] : []
	const first = rows[0]
	if (!isRecord(first) || !isRecord(first["reason"])) return undefined
	const reason = first["reason"]
	if (typeof reason["hint"] !== "string" || typeof reason["message"] !== "string") return undefined
	const path = typeof reason["path"] === "string" ? reason["path"] : error.body.path
	const message =
		path === undefined ? reason["message"] : reason["message"].replace(`${path}: `, "")
	return { path, message, hint: reason["hint"] }
}

/**
 * The batch valuation's blanket hint is replaced by the refused row's own sentence. For a negative
 * liability that sentence says a debt is the positive amount still owed (ADR-0072).
 */
export function rehint(error: AppError): AppError {
	const refusal = firstRefusal(error)
	if (refusal === undefined) return error
	const path = refusal.path ?? "the document"
	return fail(error.body.code, {
		message: error.body.message,
		...(error.body.path === undefined ? {} : { path: error.body.path }),
		hint: `Fix ${path} first: ${refusal.message}. ${refusal.hint}`,
		...(error.body.details === undefined ? {} : { details: error.body.details }),
		cause: error,
	})
}
