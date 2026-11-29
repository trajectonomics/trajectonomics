/**
 * The request and the answer of one live Reporting-year read (`POST /reread`, web ADR 0036, §3), and the replies a
 * page's transport can give. Pure: no I/O.
 */
import { z } from "zod"
import { errorBody, type ProjectionRun, projectionRun, type Read, readOf } from "../contract"
import { planNameShapeError } from "../edit/name"

/** What a page asks for to read one Reporting year live. */
export const breakdownRequest = z.strictObject({
	plan: z
		.string()
		.min(1)
		.refine((name) => planNameShapeError(name) === null, "a plan name the Dashboard may send"),
	yearStart: z.number().int().min(1).max(12),
	year: z.number().int().min(1000).max(9999),
})

/** One request to read one Reporting year. */
export type BreakdownRequest = z.infer<typeof breakdownRequest>

/** What the server answers to a breakdown read: the Read of that one year, or a refusal. */
export const breakdownAnswer = z.discriminatedUnion("ok", [
	z.strictObject({ ok: z.literal(true), breakdown: readOf(projectionRun) }),
	z.strictObject({ ok: z.literal(false), error: errorBody }),
])

/** One breakdown answer, parsed. */
export type BreakdownAnswer = z.infer<typeof breakdownAnswer>

/** What a page's transport returns for a breakdown request (web ADR 0036, §4). */
export type BreakdownReply =
	| { kind: "read"; read: Read<ProjectionRun> }
	| { kind: "busy" }
	| { kind: "waiting" }
	| { kind: "notInDemo" }
	| { kind: "failed"; message: string; retry: boolean }
