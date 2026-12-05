import { describe, expect, it } from "bun:test"
import { chanceOfSuccess, projectPath } from "../index"
import type { ReturnModel } from "../types"
import { mutate } from "./mutate"
import { resolveReturns } from "./return-rows"
import type { Returns } from "./returns"
import { createStates } from "./state"
import { income } from "./test-flows"
import { amounts, makeFixture, rowAt } from "./test-helpers"
import { valuation } from "./value"

const FULL = 4294967296

const gainful: ReturnModel = {
	id: "gainful",
	accounts: ["cash"],
	buckets: [{ returnsBps: [1000], weight: FULL }],
}

const series: Returns = {
	returnsVersion: 1,
	series: [
		{
			account: "cash",
			rows: [
				{ from: "2023-01-01", returnBps: 1000 },
				{ from: "2023-06-30", returnBps: 800 },
			],
		},
	],
}

function stateOf(cash: number) {
	const { baseline, scenario, timeline } = makeFixture({
		accounts: [{ id: "cash", kind: "asset", rate: 0 }],
		balances: { cash },
		surplus: [{ account: "cash" }],
		start: "2023-01-01",
		horizon: "2024-01-01",
	})
	const resolved = resolveReturns(series, timeline)
	return createStates(baseline, scenario, timeline.start, resolved).get("cash")!
}

const plan = makeFixture({
	accounts: [{ id: "cash", kind: "asset", rate: 0 }],
	balances: { cash: -500_000 },
	flows: [income("salary", 100_000, { start: "2026-03-01" })],
	surplus: [{ account: "cash" }],
	horizon: "2027-01-01",
	resolution: "month",
})

describe("an overdrawn asset on a Return series", () => {
	it("takes no return, so it stays at its amount", () => {
		const state = stateOf(-100_000)
		expect(valuation(state, "2023-03-01")).toBe(-100_000n)
		expect(valuation(state, "2024-01-01")).toBe(-100_000n)
	})

	// 50,000 from 1 March earns 121 of the row's 180 days: 53,361; then 8% of it: 57,630.
	it("earns only on what an inflow lifts above zero", () => {
		const state = stateOf(-100_000)
		mutate(state, "2023-03-01", 60_000n, undefined)
		expect(valuation(state, "2023-06-30")).toBe(-40_000n)
		mutate(state, "2023-06-30", 90_000n, undefined)
		expect(valuation(state, "2024-01-01")).toBe(54_000n)
		const lifted = stateOf(-40_000)
		mutate(lifted, "2023-03-01", 90_000n, undefined)
		expect(valuation(lifted, "2023-06-30")).toBe(53_361n)
		expect(valuation(lifted, "2024-01-01")).toBe(57_630n)
	})

	it("replays a Market path with the overdraft flat", () => {
		const { baseline, scenario, timeline } = plan
		const selection = { model: gainful, seed: "0000000000000000", paths: 1, index: 0 }
		const result = projectPath(baseline, scenario, timeline, selection)
		if (!result.ok) throw new Error(JSON.stringify(result.problems))
		expect(amounts(rowAt(result.projection, "2026-02-01"))).toEqual({ cash: -500_000 })
		expect(amounts(rowAt(result.projection, "2027-01-01"))).toEqual({ cash: -400_000 })
	})

	it("runs a chance of success", () => {
		const { baseline, scenario, timeline } = plan
		const options = { model: gainful, seed: "0000000000000000", paths: 3 }
		const result = chanceOfSuccess(baseline, scenario, timeline, options)
		expect(result).toMatchObject({ ok: true })
	})
})
