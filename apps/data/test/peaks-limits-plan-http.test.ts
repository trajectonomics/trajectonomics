import { describe, expect, test } from "bun:test"
import { quotaSample, withTotal } from "./support/fixtures"
import { harness } from "./support/http"
import type { PeaksBody } from "./support/peaks"
import { read, seed } from "./support/usage"

describe("GET /api/peaks limits by plan", () => {
	test("keeps a stated monthly window for OpenCode Go", async () => {
		const context = harness()
		await seed(
			context,
			[
				withTotal(500_000, {
					plan: "opencode-go",
					model: "grok-5",
					hourUtc: "2026-11-24T10:00:00.000Z",
				}),
				withTotal(700_000, {
					plan: "opencode-go",
					model: "grok-5",
					hourUtc: "2026-11-24T11:00:00.000Z",
				}),
			],
			[
				quotaSample({
					plan: "opencode-go",
					window: "monthly",
					sampledAt: "2026-11-24T10:00:00.000Z",
					usedPct: 20,
					resetsAt: "2026-11-30T00:00:00.000Z",
				}),
				quotaSample({
					plan: "opencode-go",
					window: "monthly",
					sampledAt: "2026-11-24T12:00:00.000Z",
					usedPct: 40,
					resetsAt: "2026-11-30T00:00:00.000Z",
				}),
			],
		)
		const body = (await (await read(context, "/api/peaks")).json()) as PeaksBody
		expect(body.plans[0]?.plan).toBe("opencode-go")
		expect(body.plans[0]?.limits?.thirtyDays).toEqual({
			tokens: 6_000_000,
			low: 5_714_286,
			high: 6_315_789,
			processed: { value: 6_000_000, low: 5_714_286, high: 6_315_789 },
			usd: null,
			points: 20,
			readings: 2,
			rough: true,
			mix: [{ model: "grok-5", tokens: 1, processed: 1, usd: null }],
			byModel: [
				{
					model: "grok-5",
					tokens: 6_000_000,
					low: 5_714_286,
					high: 6_315_789,
					processed: { value: 6_000_000, low: 5_714_286, high: 6_315_789 },
					usd: null,
					points: 20,
					readings: 2,
					rough: true,
				},
			],
		})
		expect(body.plans[0]?.limits?.thirtyDays?.derived).toBeUndefined()
	})
})
