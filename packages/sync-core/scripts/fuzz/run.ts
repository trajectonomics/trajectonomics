import { SyncError } from "../../src/index"
import { runCase } from "../vectors/ops"
import { isSyncCode } from "./codes"
import type { Answer, Inputs, Target } from "./target"

/** One call of a target: its answer, or the non-`SyncError` it threw, and how long it took. */
export type Run = { readonly answer?: Answer; readonly thrown?: unknown; readonly ms: number }

export async function runOne(target: Target, input: Inputs): Promise<Run> {
	const start = performance.now()
	try {
		const answer =
			target.run === undefined ? await runCase(target.op, input) : await target.run(input)
		return { answer, ms: performance.now() - start }
	} catch (error) {
		const ms = performance.now() - start
		if (error instanceof SyncError && isSyncCode(error.code)) {
			return { answer: { error: error.code }, ms }
		}
		return { thrown: error, ms }
	}
}

/** A short, one-line account of a thrown value. */
export function describeThrown(error: unknown): string {
	if (error instanceof Error) return clip(`${error.name}: ${error.message}`)
	return clip(String(error))
}

export function clip(text: string, limit = 400): string {
	return text.length > limit ? `${text.slice(0, limit)}...` : text
}
