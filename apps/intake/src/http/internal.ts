import type { z } from "zod"
import { INTERNAL_BODY_LIMIT } from "../core/limits"
import { parseBody } from "../core/validate"
import { readJson } from "./body"
import { internalGate } from "./gate"
import { errorResponse } from "./responses"

/** A validated internal body, or the response that refused it. */
export type InternalRead<T> = { ok: true; value: T } | { ok: false; response: Response }

/** The internal gate, then the JSON body and its closed schema. */
export async function readInternal<T>(
	request: Request,
	schema: z.ZodType<T>,
): Promise<InternalRead<T>> {
	const gate = await internalGate(request, INTERNAL_BODY_LIMIT)
	if (!gate.ok) return { ok: false, response: gate.response }
	const body = await readJson(request, INTERNAL_BODY_LIMIT)
	if (!body.ok) return { ok: false, response: errorResponse(body.code) }
	const parsed = parseBody(schema, body.value)
	if (!parsed.ok) return { ok: false, response: errorResponse(parsed.code) }
	return { ok: true, value: parsed.value }
}
