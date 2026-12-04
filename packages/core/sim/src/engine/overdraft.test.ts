import { describe, expect, it } from "bun:test"
import { withdrawal } from "./test-assets"
import { chargingSetup, fund } from "./test-fee"
import { amounts, rowAt, run } from "./test-helpers"
import { projected } from "./test-payout"
import { transfer } from "./test-transfer"

const year = { surplus: [{ account: "cash" }], horizon: "2027-01-01" } as const

describe("an overdrawn asset", () => {
	it("grows by the same factor as a positive balance and leaves zero at zero", () => {
		const accounts = [{ id: "cash", kind: "asset", rate: 10_000 }] as const
		const positive = run({ ...year, accounts, balances: { cash: 500 } })
		const negative = run({ ...year, accounts, balances: { cash: -500 } })
		const zero = run({ ...year, accounts, balances: { cash: 0 } })
		expect(amounts(rowAt(positive, "2027-01-01"))).toEqual({ cash: 1000 })
		expect(rowAt(positive, "2027-01-01").netWorth).toBe(1000)
		expect(amounts(rowAt(negative, "2027-01-01"))).toEqual({ cash: -1000 })
		expect(rowAt(negative, "2027-01-01").netWorth).toBe(-1000)
		expect(amounts(rowAt(zero, "2027-01-01"))).toEqual({ cash: 0 })
		expect(rowAt(zero, "2027-01-01").netWorth).toBe(0)
	})

	it("compounds a nominal overdraft as the negation of the positive balance", () => {
		const accounts = [{ id: "cash", kind: "asset", rate: 1200, compounding: "annual" }] as const
		const positive = run({ ...year, accounts, balances: { cash: 10_000 } })
		const negative = run({ ...year, accounts, balances: { cash: -10_000 } })
		// 10,000 at 1,200 bps nominal annual, read on 2027-01-01: 11,201. The overdraft matches it.
		expect(amounts(rowAt(positive, "2027-01-01"))).toEqual({ cash: 11_201 })
		expect(amounts(rowAt(negative, "2027-01-01"))).toEqual({ cash: -11_201 })
	})

	it("keeps a zero-rate overdraft and deflates it like the positive balance", () => {
		const accounts = [{ id: "cash", kind: "asset", rate: 0 }] as const
		const positive = run({ ...year, accounts, balances: { cash: 1000 }, inflation: 250 })
		const negative = run({ ...year, accounts, balances: { cash: -1000 }, inflation: 250 })
		const pos = rowAt(positive, "2027-01-01")
		const neg = rowAt(negative, "2027-01-01")
		expect(amounts(pos)).toEqual({ cash: 1000 })
		expect(amounts(neg)).toEqual({ cash: -1000 })
		expect(neg.realBalances[0]?.amount).toBe(-(pos.realBalances[0]?.amount ?? 0))
		expect(neg.realNetWorth).toBe(-pos.realNetWorth)
	})
})

describe("a fee on an overdrawn asset", () => {
	it("charges nothing, so the fee never credits the overdraft", () => {
		const overdrawn = projected(
			chargingSetup([fund()], { balances: { cash: 0, fund: -1_000_000_000 } }),
		)
		expect(amounts(rowAt(overdrawn, "2026-01-31"))["fund"]).toBe(-1_000_000_000)
		expect(amounts(rowAt(overdrawn, "2026-12-31"))["fund"]).toBe(-1_000_000_000)
	})
})

describe("moving money out of an overdrawn asset", () => {
	const a = { id: "a", kind: "asset", rate: 0 } as const
	const b = { id: "b", kind: "asset", rate: 0 } as const
	const base = {
		start: "2026-01-01",
		horizon: "2026-12-31",
		accounts: [a, b],
		balances: { a: -500_000, b: 0 },
		surplus: [{ account: "b" }],
		withdraw: ["b"],
	} as const

	it("sells nothing, so a planned sale never pays into the overdraft", () => {
		const sale = projected({
			...base,
			flows: [withdrawal("sell", "a", 100_000, { start: "2026-03-01" })],
		})
		expect(amounts(rowAt(sale, "2026-12-31"))).toEqual({ a: -500_000, b: 0 })
	})

	it("transfers nothing, so a transfer never runs backwards", () => {
		const moved = projected({
			...base,
			flows: [transfer("move", "a", "b", 100_000, { start: "2026-03-01" })],
		})
		expect(amounts(rowAt(moved, "2026-12-31"))).toEqual({ a: -500_000, b: 0 })
	})
})
