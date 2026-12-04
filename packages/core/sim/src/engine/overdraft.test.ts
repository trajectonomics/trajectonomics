import { describe, expect, it } from "bun:test"
import { amounts, rowAt, run } from "./test-helpers"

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
