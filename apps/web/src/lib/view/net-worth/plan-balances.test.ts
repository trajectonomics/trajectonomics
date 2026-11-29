import { describe, expect, test } from "bun:test"
import { demoSnapshotJson } from "../../../../scripts/demo-snapshot"
import { type Snapshot, snapshot as snapshotSchema } from "../../contract"
import { planBalancesAt } from "./plan-balances"

const DEMO: Snapshot = snapshotSchema.parse(await demoSnapshotJson())

const BANK = "01a18f41-8c00-7000-8000-0000001e8480"
const FUND = "01a18f41-8c00-7000-8000-0000002dc6c0"
const CAR_LOAN = "01a18f41-8c00-7000-8000-0000003d0900"

describe("planBalancesAt", () => {
	test("takes the first plan-year end in the month, names the Accounts and keeps the CLI's strings", () => {
		expect(planBalancesAt(DEMO, "base", "2030-07")).toEqual({
			date: "2030-10-31",
			currency: "THB",
			assets: [
				{ id: BANK, name: "Bank", amount: "1479339.05" },
				{ id: FUND, name: "Fund", amount: "1727050.27" },
				{ id: "condo", name: "condo", amount: "1301745.04" },
			],
			debts: [{ id: "condo-loan", name: "condo-loan", amount: "863179.20" }],
		})
	})

	test("leaves out a paid-off liability whose balance is zero", () => {
		const balances = planBalancesAt(DEMO, "base", "2030-07")
		expect(balances?.debts.map((debt) => debt.id)).not.toContain(CAR_LOAN)
	})

	test("returns null for a month whose plan-year end is after the plan runs out", () => {
		const read = DEMO.reads.projections["retire-early"]
		if (read === undefined || !read.ok || read.data.runsOut === null)
			throw new Error("the Demo's retire-early plan runs out")
		expect(planBalancesAt(DEMO, "retire-early", "2052-12")).toBeNull()
		expect(planBalancesAt(DEMO, "retire-early", "2030-07")).not.toBeNull()
	})

	test("returns null when the month is after the last plan-year end", () => {
		expect(planBalancesAt(DEMO, "base", "2054-01")).toBeNull()
	})

	test("returns null when the projection has no balances table", () => {
		const read = DEMO.reads.projections["base"]
		if (read === undefined || !read.ok) throw new Error("the Demo reads the base projection")
		const noTable: Snapshot = {
			...DEMO,
			reads: {
				...DEMO.reads,
				projections: {
					...DEMO.reads.projections,
					base: {
						...read,
						data: {
							...read.data,
							tables: read.data.tables.filter((table) => table.name !== "balances"),
						},
					},
				},
			},
		}
		expect(planBalancesAt(noTable, "base", "2030-07")).toBeNull()
	})

	test("returns null when the projection Read failed", () => {
		const failed: Snapshot = {
			...DEMO,
			reads: {
				...DEMO.reads,
				projections: {
					...DEMO.reads.projections,
					base: {
						argv: [],
						ok: false,
						error: { code: "LEDGER_EMPTY", exitCode: 1, message: "no ledger" },
					},
				},
			},
		}
		expect(planBalancesAt(failed, "base", "2030-07")).toBeNull()
	})

	test("puts an Account the document does not list under assets", () => {
		const read = DEMO.reads.documents["base"]
		if (read === undefined || !read.ok) throw new Error("the Demo reads the base document")
		const noAccounts: Snapshot = {
			...DEMO,
			reads: {
				...DEMO.reads,
				documents: {
					...DEMO.reads.documents,
					base: {
						...read,
						data: {
							...read.data,
							scenario: {
								...read.data.scenario,
								document: { ...read.data.scenario.document, accounts: [] },
							},
						},
					},
				},
			},
		}
		const balances = planBalancesAt(noAccounts, "base", "2030-07")
		expect(balances?.debts).toEqual([])
		expect(balances?.assets.map((asset) => asset.id)).toContain("condo-loan")
	})
})
