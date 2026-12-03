import type { z } from "zod"
import type { ErrorCode } from "./errors"

/** A schema result, with the error code the response carries when it fails. */
export type Parsed<T> = { ok: true; value: T } | { ok: false; code: ErrorCode }

function snake(name: string): string {
	return name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
}

function codeFor(error: z.ZodError): ErrorCode {
	if (error.issues.some((issue) => issue.code === "unrecognized_keys")) return "unknown_field"
	const path = error.issues[0]?.path ?? []
	const field = [...path].reverse().find((part): part is string => typeof part === "string")
	if (field === undefined) return "invalid_request"
	if (field === "id" || field === "secret") return "invalid_receipt"
	return `invalid_${snake(field)}`
}

/** Validates a body against its closed schema and names the first rule that refused it. */
export function parseBody<T>(schema: z.ZodType<T>, input: unknown): Parsed<T> {
	const result = schema.safeParse(input)
	if (result.success) return { ok: true, value: result.data }
	return { ok: false, code: codeFor(result.error) }
}
