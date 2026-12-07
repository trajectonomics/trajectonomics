import { runTrace } from "./run"
import type { Trace } from "./types"

/**
 * Delta debugging over a list (ddmin): removes chunks while `keeps` still holds, halving the chunk
 * size when no chunk can go. `maxRuns` caps the calls to `keeps`, so a long trace stops in bounded time.
 */
export function shrinkList<T>(
	items: readonly T[],
	keeps: (candidate: readonly T[]) => boolean,
	maxRuns: number,
): T[] {
	let current = [...items]
	let budget = maxRuns
	let parts = 2
	while (current.length >= 2 && budget > 0) {
		const found = firstKeptRemoval(current, Math.ceil(current.length / parts), keeps, budget)
		budget -= found.runs
		if (found.list !== undefined) {
			current = found.list
			parts = Math.max(parts - 1, 2)
		} else if (parts >= current.length) {
			break
		} else {
			parts = Math.min(current.length, parts * 2)
		}
	}
	return current
}

/** The first chunk of `size` whose removal `keeps` accepts, and the runs spent looking. */
function firstKeptRemoval<T>(
	items: readonly T[],
	size: number,
	keeps: (candidate: readonly T[]) => boolean,
	budget: number,
): { readonly list: T[] | undefined; readonly runs: number } {
	let runs = 0
	for (let start = 0; start < items.length && runs < budget; start += size) {
		const candidate = [...items.slice(0, start), ...items.slice(start + size)]
		runs += 1
		if (keeps(candidate)) return { list: candidate, runs }
	}
	return { list: undefined, runs }
}

/** The smallest set of events that still fails with `kind` (ADR 0008: a failure is kept as a scenario). */
export function shrinkTrace(trace: Trace, kind: string, maxRuns = 400): Trace {
	const keeps = (events: readonly Trace["events"][number][]): boolean =>
		runTrace({ ...trace, events }).failures.some((failure) => failure.kind === kind)
	return { ...trace, events: shrinkList(trace.events, keeps, maxRuns) }
}
