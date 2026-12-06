import type { UsageRow } from "@trajectonomics/data-collector/types"
import type { QuotaSample } from "../../src/core/types"

/** The issuer tests configure; the verifier never calls it. */
export const TEST_ISSUER = "https://platform.trajectonomics.com"

/** The issuer a token minted before the host move names (auth ADR 0006). */
export const TEST_LEGACY_ISSUER = "https://auth.trajectonomics.com"

/** The token subject every ingest test sends as; the harness binds it as the org (ADR 0015). */
export const TEST_SUB = "auth-user-a"

/** A fixed clock: 2026-11-25T12:34:56Z. */
export const NOW_MS = Date.parse("2026-11-25T12:34:56.000Z")
export const NOW_ISO = new Date(NOW_MS).toISOString()

/** A synthetic usage row, hand-written and within every rule. */
export function usageRow(overrides: Partial<UsageRow> = {}): UsageRow {
	return {
		contributor: "trajectonomics",
		machine: "m-0123abcd",
		plan: "claude",
		model: "claude-opus-5-5",
		hourUtc: "2026-11-24T00:00:00.000Z",
		granularity: "hour",
		tokensIn: 10,
		tokensOut: 20,
		cacheRead: 30,
		cacheWrite: 40,
		tokensTotal: 100,
		requests: 1,
		source: "claude-code",
		bestEffort: false,
		...overrides,
	}
}

/** A synthetic quota sample, hand-written and within every rule. */
export function quotaSample(overrides: Partial<QuotaSample> = {}): QuotaSample {
	return {
		contributor: "trajectonomics",
		plan: "claude",
		window: "five_hour",
		sampledAt: "2026-11-24T00:00:00.000Z",
		usedPct: 42.5,
		resetsAt: "2026-11-24T05:00:00.000Z",
		...overrides,
	}
}

/** A row whose total is the only token figure, so a synthetic sum is not checked against parts. */
export function withTotal(total: number, overrides: Partial<UsageRow> = {}): UsageRow {
	return usageRow({
		tokensIn: null,
		tokensOut: null,
		cacheRead: null,
		cacheWrite: null,
		tokensTotal: total,
		...overrides,
	})
}
