import { describe, expect, test } from "bun:test"
import { demoSnapshotJson } from "../../../../scripts/demo-snapshot"
import {
	type AssumedItem,
	type ScenarioDocument,
	type Snapshot,
	scenarioDocument,
	snapshot,
} from "../../contract"
import { accuracyChecklist } from "./checklist"
import { allowance, DOCUMENT, filled, taxFigure, unlabelled } from "./fixtures.test-support"

const no = { argv: [], ok: false as const, error: { code: "none", exitCode: 4, message: "none" } }
const params = {
	asOf: "2026-10-31",
	horizon: "2053-12-31",
	scenarios: ["base"],
	compare: null,
	birthDate: null,
	ages: [],
	historyDates: ["2026-10-31"],
}
const levied = { ...DOCUMENT, levies: [{}] }
const household = (roles: readonly ("holder" | "partner")[]) => ({
	schemaVersion: 2,
	people: roles.map((role) => ({ id: role, born: "1990-01", lifeExpectancy: 90, role })),
	anchors: [],
})

/** A Snapshot whose base plan holds the given assumed items and document. */
function snap(
	items: readonly AssumedItem[] | undefined,
	doc: ScenarioDocument = levied,
	roles: readonly ("holder" | "partner")[] = ["holder"],
): Snapshot {
	return snapshot.parse({
		snapshotVersion: 1,
		cliVersion: "0.0.0",
		params,
		reads: {
			doctor: no,
			accounts: no,
			balance: no,
			netWorth: no,
			netWorthHistory: [],
			pnl: no,
			transactions: no,
			baseline: no,
			scenarios: no,
			projections: {},
			fi: {},
			compare: null,
			documents: {
				base: {
					argv: [],
					ok: true,
					data: {
						scenario: {
							id: "base",
							name: "base",
							contentHash: "h",
							forkedFrom: null,
							version: 1,
							createdAt: "t",
							updatedAt: "t",
							document: doc,
							household: household(roles),
							householdHash: "h",
							...(items === undefined ? {} : { assumed: items }),
						},
					},
				},
			},
		},
	})
}

const view = (
	items: readonly AssumedItem[] | undefined,
	doc: ScenarioDocument = levied,
	roles: readonly ("holder" | "partner")[] = ["holder"],
) => accuracyChecklist(snap(items, doc, roles), "base", "?scenario=trial")
const step = (checklist: ReturnType<typeof accuracyChecklist>, key: string) =>
	checklist?.steps.find((one) => one.key === key)

describe("the Overview's accuracy checklist", () => {
	test("is complete when the plan assumes nothing and its household has a holder", () => {
		const list = view([])
		expect(list?.total).toBe(8)
		expect(list?.done).toBe(8)
		expect(list?.complete).toBe(true)
		expect(list?.percent).toBe(100)
		expect(list?.steps.every((one) => one.done && one.href === null)).toBe(true)
		// The Plan page draws no list for a plan that assumes nothing, so the card links to none.
		expect(list?.listHref).toBeNull()
	})

	test("links to the Plan page's list while the plan assumes something", () => {
		expect(view([filled("economy.inflation", 0)])?.listHref).toBe(
			"/projection/?scenario=trial#assumed",
		)
	})

	test("ticks a group's step when the plan lists nothing for it", () => {
		const items = [
			["inflation", filled("economy.inflation", 0)],
			["account-rates", filled("accounts.cash.rate", 0)],
			["debt-rates", filled("accounts.car-loan.rate", 0)],
			["amounts", filled("flows.salary.amount", "1.00")],
			["unlabelled", unlabelled("salary")],
			["allowances", allowance("lifeInsurance")],
			["tax-figures", taxFigure("a.b", "A note.")],
		] as const
		for (const [key, item] of items) {
			expect(step(view([]), key)?.done, key).toBe(true)
			expect(step(view([item]), key)?.done, key).toBe(false)
		}
	})

	test("ticks the household only when its people include the holder", () => {
		expect(step(view([], levied, ["holder"]), "household")?.done).toBe(true)
		expect(step(view([], levied, ["partner"]), "household")?.done).toBe(false)
	})

	test("leaves out a step that does not apply", () => {
		const empty = scenarioDocument.parse({ currency: "THB", accounts: [], flows: [] })
		expect(view([], empty)?.steps.map((one) => one.key)).toEqual(["household", "inflation"])
		const expenses = scenarioDocument.parse({
			currency: "THB",
			accounts: [],
			levies: [{}],
			flows: [
				{ id: "rent", kind: "expense", amount: "1.00", frequency: "monthly", start: "2026-01-01" },
			],
		})
		expect(step(view([], expenses), "unlabelled")).toBeUndefined()
		expect(step(view([], expenses), "allowances")?.done).toBe(true)
	})

	test("is null when the plan, the read or the assumed list is missing", () => {
		expect(accuracyChecklist(snap(undefined), "base", "")).toBeNull()
		expect(accuracyChecklist(snap([]), null, "")).toBeNull()
	})

	test("takes the amounts link from the first line of its group", () => {
		const items = [filled("flows.rent.amount", "2.00"), filled("flows.salary.amount", "1.00")]
		expect(step(view(items), "amounts")?.href).toBe("/expenses/?scenario=trial")
	})

	test("counts the real Demo plans", async () => {
		const demo = snapshot.parse(await demoSnapshotJson())
		const base = accuracyChecklist(demo, "base", "?demo=1")
		expect(base?.total).toBe(8)
		expect(base?.done).toBe(6)
		expect(base?.steps.filter((one) => !one.done).map((one) => one.key)).toEqual([
			"unlabelled",
			"allowances",
		])
		const joint = accuracyChecklist(demo, "joint", "?demo=1")
		expect(joint?.done).toBe(6)
		expect(joint?.steps.filter((one) => !one.done).map((one) => one.key)).toEqual([
			"allowances",
			"tax-figures",
		])
	})
})
