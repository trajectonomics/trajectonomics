/** The counts one Grok Build model entry carries. Every fixture here is synthetic. */
export type Counts = {
	inputTokens?: number
	outputTokens?: number
	cachedReadTokens?: number
	cacheCreationTokens?: number
	reasoningTokens?: number
	modelCalls?: number
}

/** One synthetic turn; every field is hand-written, never copied from a real session. */
export function turn(
	turnId: string | null,
	turnNumber: number,
	endedAt: string,
	modelUsage: Record<string, Counts> | undefined,
	primaryModelId = "grok-4.7",
): Record<string, unknown> {
	return {
		turnNumber,
		endedAt,
		...(turnId === null ? {} : { turnId }),
		inputTokens: 300,
		outputTokens: 30,
		cachedReadTokens: 100,
		cacheCreationTokens: 0,
		reasoningTokens: 10,
		totalTokens: 330,
		modelCalls: 2,
		primaryModelId,
		...(modelUsage === undefined ? {} : { modelUsage }),
	}
}

/** One synthetic usage.json: `session` carries totals far larger than any turn, to prove it is ignored. */
export function usageFile(sessionId: string, turns: readonly unknown[]): string {
	return JSON.stringify({
		sessionId,
		updatedAt: "2026-12-01T08:20:00.000000000+00:00",
		session: {
			inputTokens: 9_999,
			outputTokens: 9_999,
			cachedReadTokens: 9_999,
			cacheCreationTokens: 9_999,
			totalTokens: 19_998,
			modelCalls: 99,
			primaryModelId: "grok-4.7",
			modelUsage: {},
		},
		turns,
	})
}

export const COUNTS: Counts = {
	inputTokens: 300,
	outputTokens: 30,
	cachedReadTokens: 100,
	cacheCreationTokens: 0,
	reasoningTokens: 10,
	modelCalls: 2,
}
