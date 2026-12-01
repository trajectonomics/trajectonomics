import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { bodyWithWork, workProblemOf } from "./work-body"
import { withJob } from "./work-rows"

const STORED = coupleBody()

/** One income row at the amount the test names. */
const SALARY = {
	id: "in-7" as const,
	label: "Salary",
	amount: "30000",
	frequency: "monthly" as const,
	earned: true,
	owner: "me" as const,
}

describe("the body a step Work save sends", () => {
	test("replaces the jobs, the incomes and the pot, and keeps every other answer", () => {
		const people = withJob(STORED.people, "me", "office")
		const next = bodyWithWork(STORED, {
			people,
			incomes: [SALARY],
			pot: [{ person: "me", amount: "15000" }],
		})
		expect(next.people.find((person) => person.id === "me")).toMatchObject({ work: "office" })
		expect(next.incomes).toEqual([SALARY])
		expect(next.pot).toEqual([{ person: "me", amount: "15000" }])
		expect(next.costs).toEqual(STORED.costs)
		expect(next.accountOwners).toEqual(STORED.accountOwners)
		expect(next.stopAge).toBe(STORED.stopAge)
		expect(next.married).toBe(STORED.married)
	})

	test("sends no pot at all for all together", () => {
		const next = bodyWithWork(STORED, { people: STORED.people, incomes: [], pot: null })
		expect(next).not.toHaveProperty("pot")
		expect(next.tax).toBeNull()
	})
})

describe("the row a local refusal names", () => {
	test("is the income row a path names", () => {
		const body = bodyWithWork(STORED, { people: STORED.people, incomes: [SALARY], pot: null })
		const error = {
			issues: [{ path: ["incomes", 0, "label"], message: "Enter a name." }],
		}
		expect(workProblemOf(error, body)).toEqual({
			row: "in-7",
			message: "Enter a name.",
			hint: null,
			fromCli: false,
		})
	})

	test("is the pot row a path names, and none for a path outside both", () => {
		const pot = [{ person: "partner", amount: "1000" }]
		const body = bodyWithWork(STORED, { people: STORED.people, incomes: [], pot })
		const error = { issues: [{ path: ["pot", 0, "amount"], message: "Enter an amount." }] }
		expect(workProblemOf(error, body).row).toBe("partner")
		expect(workProblemOf({ issues: [{ path: ["people"], message: "No." }] }, body).row).toBeNull()
	})
})
