import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { reportingRunFixture } from "../cashflow/reporting-fixtures.test-support"
import { planLedger } from "./route-fixtures.test-support"
import type { IncomeDraft, PotDraft } from "./work"
import { planIncome, workScene } from "./work-scene"
import { scenePeople } from "./you-scene"

const AS_OF = "2026-11-30"
const PEOPLE = scenePeople(coupleBody().people, coupleBody().people, AS_OF).filter(
	(person) => person.role !== "dependent",
)

/** One income row at the amount the test names. */
function row(
	id: string,
	label: string,
	amount: string,
	owner: "me" | "partner" | "shared",
): IncomeDraft {
	return {
		id: id as `in-${number}`,
		label,
		amount,
		frequency: label === "Bonus" ? "annual" : "monthly",
		earned: true,
		owner,
	}
}

/** A plan Snapshot whose "My plan" read carries the Cash flow Reporting years. */
function projected() {
	const base = planLedger()
	return {
		...base,
		reads: {
			...base.reads,
			projections: {
				"My plan": { argv: [], ok: true as const, data: reportingRunFixture() },
			},
		},
	}
}

describe("the Work picture's echo", () => {
	test("draws each income in its owner's jar, and a shared one between the two", () => {
		const scene = workScene(
			PEOPLE,
			[row("in-1", "Salary", "30000", "me"), row("in-2", "Bonus", "50000", "shared")],
			[],
		)
		expect(scene.jars.get("me")).toEqual([{ key: "in-1", text: "Salary ฿30,000/mo" }])
		expect(scene.jars.get("partner")).toEqual([])
		expect(scene.shared).toEqual([{ key: "in-2", text: "Bonus ฿50,000/yr" }])
		expect(scene.income).toBeNull()
		expect(scene.summary).toEqual(["Ploy", "Salary ฿30,000/mo", "Ton", "Bonus ฿50,000/yr"])
	})

	test("keys two identical lines apart by the row that gave them", () => {
		const scene = workScene(
			PEOPLE,
			[row("in-1", "Bonus", "5000", "me"), row("in-2", "Bonus", "5000", "me")],
			[],
		)
		expect(scene.jars.get("me")).toEqual([
			{ key: "in-1", text: "Bonus ฿5,000/yr" },
			{ key: "in-2", text: "Bonus ฿5,000/yr" },
		])
	})

	test("draws the pot between the two, one line per adult, and never a total", () => {
		const pot: PotDraft[] = [
			{ person: "me", amount: "15000" },
			{ person: "partner", amount: "14000" },
		]
		expect(workScene(PEOPLE, [], pot).pot).toEqual([
			{ key: "pot-me", text: "Ploy puts in ฿15,000/mo" },
			{ key: "pot-partner", text: "Ton puts in ฿14,000/mo" },
		])
	})

	test("leaves an amount still empty off the picture", () => {
		expect(workScene(PEOPLE, [row("in-1", "Salary", "", "me")], []).jars.get("me")).toEqual([])
	})

	test("adds the plan's first full year's income, past the year the As-of cuts short", () => {
		const income = planIncome(projected())
		expect(income).toEqual({ year: 2027, amount: "1000.00" })
		expect(workScene(PEOPLE, [], [], income).income).toBe("Income in 2027: ฿1,000.00")
	})

	test("has no plan income without the Reporting years read", () => {
		expect(planIncome(planLedger())).toBeNull()
	})
})
