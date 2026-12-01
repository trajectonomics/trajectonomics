import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import type { IncomeDraft } from "./work"
import {
	addPayRow,
	changeIncome,
	ownedRowOf,
	relabelPayRow,
	removeNamesOf,
	withJob,
} from "./work-rows"

const PEOPLE = coupleBody().people

/** One income row at the amount the test names. */
function row(id: string, label: string, owner: "me" | "partner" | "shared"): IncomeDraft {
	return {
		id: id as `in-${number}`,
		label,
		amount: "1000",
		frequency: "monthly",
		earned: true,
		owner,
	}
}

describe("an adult's job", () => {
	test("is set on the one person, leaving the partner and the dependents alone", () => {
		const people = withJob(PEOPLE, "me", "office")
		expect(people.find((one) => one.id === "me")).toMatchObject({ work: "office" })
		expect(people.find((one) => one.id === "partner")).toMatchObject({ work: "tech" })
		expect(people.find((one) => one.id === "dep-1")).not.toHaveProperty("work")
	})

	test("is cleared when the caller states none", () => {
		const people = withJob(PEOPLE, "me", undefined)
		expect(people.find((one) => one.id === "me")).not.toHaveProperty("work")
	})

	test("never changes a dependent", () => {
		expect(withJob(PEOPLE, "dep-1", "teacher")).toEqual(PEOPLE)
	})
})

describe("the pay row a job gives", () => {
	test("is Salary for an employee and Earnings for a business, monthly and earned", () => {
		expect(addPayRow([], "me", "office", "in-1")).toEqual([
			{
				id: "in-1",
				label: "Salary",
				amount: "",
				frequency: "monthly",
				earned: true,
				owner: "me",
				kind: "pay",
			},
		])
		expect(addPayRow([], "me", "freelance", "in-2")[0]).toMatchObject({
			label: "Earnings",
		})
	})

	test("is added only to a person with no income row, which the caller checks", () => {
		const rows = [row("in-1", "Bonus", "me")]
		expect(ownedRowOf(rows, "me")?.id).toBe("in-1")
		expect(ownedRowOf(rows, "partner")).toBeUndefined()
	})

	test("is not added for a job with no pay, nor does it remove one", () => {
		const rows = [row("in-1", "Salary", "me")]
		expect(addPayRow(rows, "me", "student", "in-2")).toBe(rows)
		expect(addPayRow(rows, "me", undefined, "in-2")).toBe(rows)
	})
})

describe("relabelling a job's pay row", () => {
	const rows = [
		row("in-1", "Salary", "me"),
		row("in-2", "Bonus", "me"),
		row("in-3", "Earnings", "partner"),
	]

	test("renames Salary to Earnings and back, and leaves a named row alone", () => {
		const business = relabelPayRow(rows, "me", "business")
		expect(business[0]?.label).toBe("Earnings")
		expect(business[1]?.label).toBe("Bonus")
		expect(business[2]?.label).toBe("Earnings")
		expect(relabelPayRow(rows, "me", "teacher")[0]?.label).toBe("Salary")
	})

	test("changes nothing for a job with no pay", () => {
		expect(relabelPayRow(rows, "me", "retired")).toBe(rows)
	})
})

describe("one field of an income row", () => {
	test("changes that row and no other", () => {
		const rows = [row("in-1", "Salary", "me"), row("in-2", "Bonus", "me")]
		const changed = changeIncome(rows, "in-2", { amount: "50,000", frequency: "annual" })
		expect(changed[0]).toEqual(rows[0])
		expect(changed[1]).toMatchObject({ amount: "50,000", frequency: "annual" })
	})
})

describe("the Remove button's name", () => {
	const names = { holder: "Ploy", partner: "Ton", both: "Both" }

	test("names the row and its owner, numbering a label two rows share", () => {
		const rows = [
			row("in-1", "Salary", "me"),
			row("in-2", "Bonus", "me"),
			row("in-3", "Bonus", "me"),
			row("in-4", "Earnings", "partner"),
		]
		const remove = removeNamesOf(rows, names)
		expect(remove.get("in-1")).toBe("Remove Salary of Ploy")
		expect(remove.get("in-2")).toBe("Remove Bonus 1 of Ploy")
		expect(remove.get("in-3")).toBe("Remove Bonus 2 of Ploy")
		expect(remove.get("in-4")).toBe("Remove Earnings of Ton")
	})

	test("names an unnamed row by its word", () => {
		expect(removeNamesOf([row("in-1", "", "shared")], names).get("in-1")).toBe(
			"Remove income of Both",
		)
	})
})
