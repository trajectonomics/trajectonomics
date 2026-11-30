import type { MetricId } from "../core/types"

/** A non-OK status, or a body whose figure failed validation. */
export class SourceFailure extends Error {
	constructor(readonly status: number) {
		super(`HTTP ${status}`)
	}
}

/**
 * Reads one vendor's JSON with a 10-second ceiling on the outbound request, and validates its
 * figure before it can become a stored metric. The parsed value is whatever the metric stores: one
 * number for a count, a day's series for page views. A timeout rejects like any other failure.
 */
export async function sourceValue<T>(
	fetchFn: typeof fetch,
	url: string,
	init: RequestInit,
	parse: (json: unknown) => T | null,
): Promise<T> {
	const response = await fetchFn(url, {
		...init,
		redirect: "manual",
		signal: AbortSignal.timeout(10_000),
	})
	if (!response.ok) throw new SourceFailure(response.status)
	const value = parse(await response.json())
	if (value === null) throw new SourceFailure(response.status)
	return value
}

/** One line per failed metric: the status when there is one, never a secret or a body. */
export function warnFailure(metric: MetricId, error: unknown): void {
	const status = error instanceof SourceFailure ? ` (HTTP ${error.status})` : ""
	console.warn(`data: product metric ${metric} failed${status}`)
}
