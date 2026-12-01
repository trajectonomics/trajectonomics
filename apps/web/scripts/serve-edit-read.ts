// The bodies a write request may carry: an Edit, a what-if or a reread, refused when malformed.
import type { ErrorBody } from "../src/lib/contract"
import { nestsPast } from "../src/lib/edit/depth"
import { type Edit, editSchema } from "../src/lib/edit/edit"
import { type Reread, rereadSchema } from "../src/lib/edit/reread"
import { type WhatIfBody, whatIfSchema } from "../src/lib/what-if/overrides"
import { REFUSED_EXIT_CODE } from "./serve-edit-answer"

/** Runs a schema read that a hostile body could make throw (a stack overflow); that is a refusal, never a 500. */
function safely<T>(read: () => T): T | null {
	try {
		return read()
	} catch {
		return null
	}
}

/** Reads the body as an Edit of the closed list: refused when it is not JSON, or names no Edit. */
export async function readEdit(
	request: Request,
): Promise<{ ok: true; edit: Edit } | { ok: false; error: ErrorBody }> {
	const invalid = (message: string) => ({
		ok: false as const,
		error: { code: "invalid_edit", exitCode: REFUSED_EXIT_CODE, message },
	})
	let value: unknown
	try {
		value = await request.json()
	} catch {
		return invalid("The Edit is not JSON.")
	}
	if (nestsPast(value)) return invalid("The Edit nests deeper than the Dashboard sends.")
	const parsed = safely(() => editSchema.safeParse(value))
	return parsed?.success
		? { ok: true, edit: parsed.data }
		: invalid("The Edit is not one the Dashboard may send.")
}

/** Reads the body as a what-if of the closed shape: refused when it is not JSON, or names a bad plan or Override. */
export async function readWhatIf(
	request: Request,
): Promise<{ ok: true; whatIf: WhatIfBody } | { ok: false; error: ErrorBody }> {
	const invalid = (message: string) => ({
		ok: false as const,
		error: { code: "invalid_what_if", exitCode: REFUSED_EXIT_CODE, message },
	})
	let value: unknown
	try {
		value = await request.json()
	} catch {
		return invalid("The what-if is not JSON.")
	}
	if (nestsPast(value)) return invalid("The what-if nests deeper than the Dashboard sends.")
	const parsed = safely(() => whatIfSchema.safeParse(value))
	return parsed?.success
		? { ok: true, whatIf: parsed.data }
		: invalid("The what-if is not one the Dashboard may send.")
}

/** Reads the body of a reread: refused when it is not JSON, nests too deep, or holds more than the allowance inputs. */
export async function readReread(
	request: Request,
): Promise<{ ok: true; reread: Reread } | { ok: false; error: ErrorBody }> {
	const invalid = (message: string) => ({
		ok: false as const,
		error: { code: "invalid_reread", exitCode: REFUSED_EXIT_CODE, message },
	})
	let value: unknown
	try {
		value = await request.json()
	} catch {
		return invalid("The reread is not JSON.")
	}
	if (nestsPast(value)) return invalid("The reread nests deeper than the Dashboard sends.")
	const parsed = safely(() => rereadSchema.safeParse(value))
	return parsed?.success
		? { ok: true, reread: parsed.data }
		: invalid("The reread is not one the Dashboard may send.")
}
