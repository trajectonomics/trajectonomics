import { type AppError, fail } from "../../errors"

/** A refusal inside one row names that row, as ADR-0020 requires of every document form. */
export function rowPath(index: number, field: string): string {
	return `document.accounts[${index}].${field}`
}

/** Rebuilds a refusal so its path names the row that was refused. */
export function at(error: AppError, path: string): AppError {
	return fail(error.body.code, {
		message: error.body.message,
		path,
		...(error.body.hint === undefined ? {} : { hint: error.body.hint }),
		...(error.body.details === undefined ? {} : { details: error.body.details }),
		cause: error,
	})
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}
