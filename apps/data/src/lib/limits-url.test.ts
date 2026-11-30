import { describe, expect, test } from "bun:test"
import { DEFAULT_LIMITS_STATE, limitsFromSearch, limitsToSearch } from "./limits-url"

describe("limitsFromSearch", () => {
	test("takes the defaults from an empty search", () => {
		expect(limitsFromSearch("")).toEqual(DEFAULT_LIMITS_STATE)
		expect(limitsFromSearch("?plans=claude")).toEqual(DEFAULT_LIMITS_STATE)
	})

	test("reads the three view parameters", () => {
		expect(limitsFromSearch("?limits=mix&window=fiveHours&unit=usd")).toEqual({
			view: "mix",
			window: "fiveHours",
			unit: "usd",
		})
	})

	test("falls back on an unknown value", () => {
		expect(limitsFromSearch("?limits=other&window=today&unit=cache")).toEqual(DEFAULT_LIMITS_STATE)
	})
})

describe("limitsToSearch", () => {
	test("omits a parameter that holds its default", () => {
		expect(limitsToSearch("", { ...DEFAULT_LIMITS_STATE })).toBe("")
		expect(
			limitsToSearch("?window=sevenDays", {
				view: "model",
				window: "sevenDays",
				unit: "processed",
			}),
		).toBe("")
	})

	test("writes a non-default state", () => {
		const params = new URLSearchParams(
			limitsToSearch("", { view: "mix", window: "thirtyDays", unit: "tokens" }),
		)
		expect(params.get("limits")).toBe("mix")
		expect(params.get("window")).toBe("thirtyDays")
		expect(params.get("unit")).toBe("tokens")
	})

	test("keeps every parameter the chart does not own", () => {
		const search = "?plans=claude%3AMax&models=opus&asOf=2026-11-30&limits=mix"
		const params = new URLSearchParams(
			limitsToSearch(search, { view: "model", window: "sevenDays", unit: "processed" }),
		)
		expect(params.get("plans")).toBe("claude:Max")
		expect(params.get("models")).toBe("opus")
		expect(params.get("asOf")).toBe("2026-11-30")
		expect(params.has("limits")).toBe(false)
	})

	test("round trips any valid state", () => {
		const state = { view: "mix", window: "fiveHours", unit: "usd" } as const
		expect(limitsFromSearch(limitsToSearch("?plans=all", state))).toEqual(state)
	})
})
