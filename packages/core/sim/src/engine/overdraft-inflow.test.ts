import { describe, expect, it } from "bun:test"
import type { Account, Flow, Levy } from "../types"
import { mutate } from "./mutate"
import { createStates } from "./state"
import { purchase, saleOfAll } from "./test-assets"
import { employerShare } from "./test-employer"
import { contribution, income } from "./test-flows"
import {
	amounts,
	emptyCarryIn,
	makeFixture,
	periodFrom,
	rowAt,
	type Setup,
	withCarryIn,
} from "./test-helpers"
import { projected } from "./test-payout"
import { transfer } from "./test-transfer"

const cash: Account = { id: "cash", kind: "asset", rate: 0 }
const od: Account = { id: "od", kind: "asset", rate: 0 }

/** Cash of 1,000 and an account overdrawn by 500; the surplus lands in cash. */
function endOf(flows: readonly Flow[], extra: Partial<Setup> = {}) {
	const projection = projected({
		accounts: [cash, od],
		balances: { cash: 1000, od: -500 },
		flows,
		surplus: [{ account: "cash" }],
		withdraw: ["cash"],
		horizon: "2026-01-01",
		...extra,
	})
	return amounts(rowAt(projection, "2026-01-01"))
}

const salary = income("salary", 100_000, { frequency: "monthly", start: "2026-01-01" })

describe("money into an overdrawn asset", () => {
	const paying: Setup = {
		accounts: [cash],
		balances: { cash: -500_000 },
		flows: [salary],
		surplus: [{ account: "cash" }],
		horizon: "2026-02-01",
	}

	it("lifts the overdraft by a surplus that leaves it below zero", () => {
		const projection = projected(paying)
		expect(amounts(rowAt(projection, "2026-01-01"))).toEqual({ cash: -400_000 })
		expect(amounts(rowAt(projection, "2026-02-01"))).toEqual({ cash: -300_000 })
	})

	// 30 days at -400,000 over 31 is -3,871 on 31 January; one February day on -403,871 is -144.
	it("takes an inflow on a nominal overdraft at a compounding date", () => {
		const projection = projected({
			...paying,
			accounts: [{ ...cash, rate: 1200, compounding: "monthly" } as Account],
		})
		expect(amounts(rowAt(projection, "2026-02-01"))).toEqual({ cash: -304_015 })
	})

	// 15 days at -500,000 and 15 at -400,000 over 31 is -4,355 on 31 January, then -144.
	it("does not capitalise a nominal overdraft early for an inflow", () => {
		const projection = projected({
			...paying,
			accounts: [{ ...cash, rate: 1200, compounding: "monthly" } as Account],
			flows: [income("pay", 100_000, { start: "2026-01-16" })],
		})
		expect(amounts(rowAt(projection, "2026-02-01"))).toEqual({ cash: -404_499 })
	})

	it("fills toward an upTo target of zero", () => {
		const surplus = [{ account: "od", upTo: 0 }, { account: "cash" }]
		const end = endOf([income("pay", 100)], { surplus })
		expect(end).toEqual({ cash: 1000, od: -400 })
	})

	it("takes a purchase", () => {
		expect(endOf([purchase("buy", "od", 100)])).toEqual({ cash: 900, od: -400 })
	})

	it("takes a contribution from the day's cashflow", () => {
		const flows = [income("pay", 100), contribution("save", "od", 100)]
		expect(endOf(flows, { contribute: ["od"] })).toEqual({ cash: 1000, od: -400 })
	})

	it("takes an employer share", () => {
		expect(endOf([employerShare("er", "od", 100)])).toEqual({ cash: 1000, od: -400 })
	})

	it("takes a transfer in", () => {
		expect(endOf([transfer("t", "cash", "od", 100)])).toEqual({ cash: 900, od: -400 })
	})

	it("still refuses a debit that takes an asset further below zero", () => {
		const { baseline, scenario } = makeFixture(paying)
		const state = createStates(baseline, scenario, "2026-01-01").get("cash")!
		expect(() => mutate(state, "2026-01-01", -1n, undefined)).toThrow("Negative balance on cash")
	})
})

const gains: Levy = {
	id: "gains",
	period: { month: 1, day: 1 },
	settlement: { month: 3, day: 31 },
	measures: [
		{ id: "gain", op: "tally", label: "gain", basis: "gains" },
		{ id: "zero", op: "const", value: 0 },
	],
	due: "zero",
}
const levy = withCarryIn(gains, emptyCarryIn("2025-01-01"))
const home: Account = { id: "home", kind: "asset", rate: 0, gainLabel: "gain" }
const stock: Account = { id: "stock", kind: "asset", rate: 0, gainLabel: "gain" }

/** Sells all of `home` in June, after the inflows; the Realised gain of 2026. */
function gained(flows: readonly Flow[], extra: Partial<Setup> = {}): number {
	const projection = projected({
		accounts: [cash, home, stock],
		balances: { cash: 1000, home: -500, stock: 0 },
		flows: [...flows, saleOfAll("sell", "home", { start: "2026-06-01" })],
		surplus: [{ account: "cash" }],
		withdraw: ["cash"],
		levy,
		horizon: "2026-12-31",
		...extra,
	})
	expect(amounts(rowAt(projection, "2026-12-31"))["home"]).toBe(0)
	return periodFrom(projection, "2026-01-01").measures.find((m) => m.id === "gain")!.value
}

describe("the Cost basis of money into an overdraft", () => {
	// 200 leaves -300 and adds no basis; 400 lifts it to 100, so the basis is 100 and so is the sale.
	it("adds only what lifts the balance above zero", () => {
		const flows = [
			purchase("first", "home", 200),
			purchase("second", "home", 400, { start: "2026-02-01" }),
		]
		expect(gained(flows)).toBe(0)
	})

	// 600 of stock on a basis of 300 moves in; 100 of it ends above zero, carrying 50 of basis.
	it("carries only that share of an untaxed transfer's basis", () => {
		const extra = { balances: { cash: 0, home: -500, stock: 600 }, basis: { stock: 300 } }
		expect(gained([transfer("t", "stock", "home", 600)], extra)).toBe(50)
	})
})
