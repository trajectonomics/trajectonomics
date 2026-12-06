import { describe, expect, it } from "bun:test"
import { financialIndependence } from "../index"
import type { Account, Flow } from "../types"
import { saleOfAll } from "./test-assets"
import { expense } from "./test-flows"
import { amounts, makeFixture, rowAt, type Setup } from "./test-helpers"
import { fund, payingSetup, projected } from "./test-payout"
import { ruledExpense } from "./test-rules"
import { derivedTransfer, transferAll, transferShare } from "./test-transfer"

const a: Account = { id: "a", kind: "asset", rate: 0 }
const b: Account = { id: "b", kind: "asset", rate: 0 }

const overdrawn: Setup = {
	accounts: [a, b],
	balances: { a: -500_000, b: 0 },
	surplus: [{ account: "b" }],
	withdraw: ["b"],
	horizon: "2026-12-31",
}

function endOf(flow: Flow) {
	return amounts(rowAt(projected({ ...overdrawn, flows: [flow] }), "2026-12-31"))
}

const untouched = { a: -500_000, b: 0 }
const march = { start: "2026-03-01" } as const

describe("a derived flow out of an overdrawn asset", () => {
	it("transfers nothing when it moves all the asset holds", () => {
		expect(endOf(transferAll("t", "a", "b", march))).toEqual(untouched)
	})

	it("transfers nothing when it moves a share of the asset", () => {
		expect(endOf(transferShare("t", "a", "b", { num: 1, den: 2 }, march))).toEqual(untouched)
	})

	it("sells nothing when it sells all the asset holds", () => {
		expect(endOf(saleOfAll("s", "a", march))).toEqual(untouched)
	})

	it("still draws a derived loan from a liability that owes nothing", () => {
		const loan: Account = { id: "loan", kind: "liability", rate: 0 }
		const draw = {
			id: "draw",
			kind: "withdrawal",
			source: "loan",
			frequency: "once",
			start: "2026-03-01",
			derive: {
				measures: [
					{ id: "limit", op: "const", value: 100 },
					{ id: "owed", op: "account", account: "loan" },
					{ id: "room", op: "sub", a: "limit", b: "owed" },
				],
				result: "room",
			},
		} as const
		const setup = { ...overdrawn, accounts: [a, b, loan], flows: [draw] }
		expect(amounts(rowAt(projected(setup), "2026-12-31"))).toEqual({
			a: -500_000,
			b: 100,
			loan: 100,
		})
	})

	it("prices an FI window past it", () => {
		const flows = [
			derivedTransfer(
				"t",
				"a",
				"b",
				{ measures: [{ id: "v", op: "account", account: "a" }], result: "v" },
				{ frequency: "monthly" },
			),
			expense("living", 100, { frequency: "monthly" }),
		]
		const setup = { ...overdrawn, balances: { a: -500_000, b: 1_000_000 }, flows }
		const { baseline, scenario, timeline } = makeFixture(setup)
		const result = financialIndependence(baseline, scenario, timeline, {
			method: "survival",
			minBufferMonths: 1,
		})
		expect(result).toMatchObject({ ok: true })
	})
})

describe("a payout on an overdrawn asset", () => {
	it("pays nothing", () => {
		const projection = projected(payingSetup([fund()], { balances: { cash: 0, fund: -1_000_000 } }))
		expect(amounts(rowAt(projection, "2026-12-31"))).toEqual({ cash: 0, fund: -1_000_000 })
	})
})

describe("undrawable money", () => {
	// 1,000 locked covers the 500 unmet; the overdraft outside `withdraw` does not cancel it.
	it("is not cancelled by an overdrawn asset that is not withdrawable", () => {
		const { baseline, scenario, timeline } = makeFixture({
			accounts: [a, b, { id: "vault", kind: "asset", rate: 0, lockedUntil: "2026-06-01" }],
			balances: { a: -5000, b: 0, vault: 1000 },
			flows: [expense("bill", 500)],
			surplus: [{ account: "b" }],
			withdraw: ["b"],
			horizon: "2026-01-01",
		})
		const result = financialIndependence(baseline, scenario, timeline, { method: "survival" })
		expect(result).toMatchObject({
			ok: true,
			financialIndependence: { reachable: false, binding: "undrawableMoney" },
		})
	})
})

describe("a spending rule over an overdrawn portfolio", () => {
	it("spends nothing, so no money arrives anywhere", () => {
		const rule = {
			kind: "currentRate",
			portfolio: ["a"],
			rateBps: 400,
			rounding: "halfUp",
		} as const
		expect(endOf(ruledExpense("spend", rule, { frequency: "annual" }))).toEqual(untouched)
	})
})
