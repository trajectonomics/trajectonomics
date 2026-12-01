import { describe, expect, test } from "bun:test"
import type { ScenarioDocument } from "../contract"
import { STOP_WORK } from "./guided-flows"
import { coupleBody } from "./setup-couple-fixtures.test-support"
import { SETUP_TEMPLATE_MISMATCH, setupDocument, setupFlowIds } from "./setup-document"
import type { SetupEdit } from "./setup-edit"
import { setupBody, TEMPLATE } from "./setup-fixtures.test-support"

/** The built document, or a failed test when the template was refused. */
function built(body: SetupEdit = setupBody()): ScenarioDocument {
	const result = setupDocument(TEMPLATE, body)
	if (!result.ok) throw new Error(result.error.code)
	return result.document
}

describe("the setup plan", () => {
	test("keeps the template's Accounts, routing, economy and currency", () => {
		const document = built()
		expect(document.currency).toBe("THB")
		expect(document.accounts).toEqual([{ id: "cash", kind: "asset", rate: 0 }])
		expect(document.economy).toEqual({ inflation: 250 })
		expect(document.cashflow).toEqual({
			surplus: [{ account: "cash" }],
			contribute: [],
			withdraw: [],
		})
	})

	test("its Flows come from the answers only, with the answers' ids and amounts", () => {
		const document = built()
		expect(document.flows.map((flow) => flow.id)).toEqual([
			"in-1",
			"in-4",
			"out-2",
			"out-3",
			"out-5",
		])
		expect(document.flows[0]).toMatchObject({
			kind: "income",
			displayLabel: "Salary",
			amount: "30000",
			frequency: "monthly",
			earned: true,
			start: "2026-12-01",
			growth: "inflation",
			endAt: STOP_WORK,
		})
		expect(document.flows[1]).toMatchObject({ earned: false, frequency: "annual", amount: "60000" })
		expect(document.flows[1]?.endAt).toBeUndefined()
		expect(document.flows[2]).toMatchObject({
			kind: "expense",
			displayLabel: "Costs for Mai",
			amount: "8000",
		})
		expect(document.flows[2]?.endAt).toBeUndefined()
	})

	test("a stop age adds the stop-work Milestone and ends earned incomes there", () => {
		const milestones = built().milestones ?? []
		expect(milestones).toContainEqual({
			id: STOP_WORK,
			displayLabel: "Stop work",
			combine: "all",
			criteria: [{ id: "age", kind: "date", on: "2026-12-01" }],
		})
	})

	test("no stop age adds neither the Milestone nor any endAt", () => {
		const document = built(setupBody({ stopAge: null }))
		expect(document.milestones).toBeUndefined()
		expect(document.flows.every((flow) => flow.endAt === undefined)).toBe(true)
	})

	test("a template that is not the contract's document is a typed refusal", () => {
		for (const text of ["not json", JSON.stringify({ currency: "THB" })]) {
			const result = setupDocument(text, setupBody())
			expect(result.ok).toBe(false)
			if (!result.ok) expect(result.error.code).toBe(SETUP_TEMPLATE_MISMATCH)
		}
	})

	test("ids stay stable across saves: the same answers build the same bytes", () => {
		const once = built()
		const twice = built()
		expect(twice).toEqual(once)
		expect(JSON.stringify(twice)).toBe(JSON.stringify(once))
	})

	test("the Flow ids helper states the builder's own order", () => {
		for (const body of [setupBody(), coupleBody()]) {
			const result = setupDocument(TEMPLATE, body)
			if (!result.ok) throw new Error(result.error.code)
			expect(setupFlowIds(body)).toEqual(result.document.flows.map((flow) => flow.id))
		}
	})
})
