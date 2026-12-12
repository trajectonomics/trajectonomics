import { describe, expect, it } from "bun:test"
import { mergeActivity } from "./activity"

describe("mergeActivity", () => {
	it("orders newest first, drops unreadable dates and caps the log", () => {
		const merged = mergeActivity([
			{ kind: "sign-in", at: "2026-01-01T00:00:00.000Z" },
			{ kind: "mcp-issued", at: "2026-03-01T00:00:00.000Z" },
			{ kind: "grant", at: "not-a-date", detail: "OpenJot" },
			{ kind: "consent-yes", at: "2026-02-01T00:00:00.000Z" },
		])
		expect(merged.map((event) => event.kind)).toEqual(["mcp-issued", "consent-yes", "sign-in"])

		const capped = mergeActivity(
			Array.from({ length: 60 }, (_, i) => ({
				kind: "sign-in" as const,
				at: new Date(1000 + i).toISOString(),
			})),
		)
		expect(capped).toHaveLength(50)
		expect(capped[0]?.at).toBe(new Date(1059).toISOString())
	})
})
