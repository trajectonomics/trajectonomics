import type { z } from "zod"
import { type ErrorBody, errorBody, type Read } from "../contract"

/** What one `traj` call printed: its exit code and both streams, as text. */
export type Captured = { code: number; stdout: string; stderr: string }

/** The error a Read keeps when the CLI's output does not match the contract. */
export const CONTRACT_MISMATCH = "contract_mismatch"

function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
	try {
		return { ok: true, value: JSON.parse(text) }
	} catch {
		return { ok: false }
	}
}

function mismatch(argv: string[], message: string): Read<never> {
	return { argv, ok: false, error: { code: CONTRACT_MISMATCH, exitCode: 1, message } }
}

/** The first issue of a failed parse, with the zod path that names the field. */
function describe(issue: { path: PropertyKey[]; message: string }): string {
	const path = issue.path.map(String).join(".")
	return `${path === "" ? "(root)" : path}: ${issue.message}`
}

/** The error envelope on stderr, when it holds one. */
function envelopeOf(stderr: string) {
	const parsed = parseJson(stderr)
	return parsed.ok ? errorBody.safeParse(getError(parsed.value)) : null
}

/** The envelope a failed call printed on stderr, or a plain error when the stderr holds none. */
function failure(argv: string[], captured: Captured): Read<never> {
	const envelope = envelopeOf(captured.stderr)
	if (envelope?.success) return { argv, ok: false, error: envelope.data }
	const message = captured.stderr.trim() || `openretire exited with code ${captured.code}`
	return { argv, ok: false, error: unparsed(captured.code, message) }
}

function getError(value: unknown): unknown {
	return typeof value === "object" && value !== null && "error" in value ? value.error : undefined
}

function unparsed(exitCode: number, message: string): ErrorBody {
	return { code: "unparsed_error", exitCode, message }
}

/**
 * Turns one call's output into a Read: the leaf's schema checks the data of a successful call, and the
 * error envelope of a failed one is kept as the CLI printed it. Pure: the caller spawns the process.
 *
 * A payload that satisfies the schema is a Read even at a non-zero exit: `doctor` prints its result
 * and exits 1 when a check fails (#1636), and the Health page needs those checks exactly then. But an
 * error envelope on stderr still wins at a non-zero exit: a failed call that printed both streams is
 * a failure, whatever its stdout holds.
 */
export function decodeRead<T>(argv: string[], captured: Captured, schema: z.ZodType<T>): Read<T> {
	const parsed = parseJson(captured.stdout)
	if (parsed.ok) {
		const checked = schema.safeParse(parsed.value)
		if (checked.success) {
			if (captured.code !== 0 && envelopeOf(captured.stderr)?.success) {
				return failure(argv, captured)
			}
			return { argv, ok: true, data: checked.data }
		}
		if (captured.code !== 0) return failure(argv, captured)
		return mismatch(argv, describe(checked.error.issues[0] ?? { path: [], message: "invalid" }))
	}
	if (captured.code !== 0) return failure(argv, captured)
	return mismatch(argv, "stdout is not JSON")
}
