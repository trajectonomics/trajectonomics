import { describe, expect, test } from "bun:test"
import type { ErrorBody } from "../../contract"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { setupRefusal } from "../../edit/setup-refusal"
import { bodyWithWork, workProblemOf, workWrittenOf } from "./work-body"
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
			message: "Name this income, or remove this row.",
			hint: null,
			fromCli: false,
		})
	})

	test("gives a bad amount plain words, and the pot row a `pot-<person>` id", () => {
		const pot = [{ person: "partner", amount: "25k" }]
		const body = bodyWithWork(STORED, { people: STORED.people, incomes: [], pot })
		const bad = { issues: [{ path: ["incomes", 0, "amount"], message: "a plain amount" }] }
		expect(workProblemOf(bad, body)).toMatchObject({
			row: null,
			message: "Enter an amount such as 25000, or remove this row.",
		})
		const potBad = { issues: [{ path: ["pot", 0, "amount"], message: "a plain amount" }] }
		expect(workProblemOf(potBad, body)).toMatchObject({
			row: "pot-partner",
			message: "Enter an amount such as 25000.",
		})
	})

	test("is the pot row a path names, and none for a path outside every row", () => {
		const pot = [{ person: "partner", amount: "1000" }]
		const body = bodyWithWork(STORED, { people: STORED.people, incomes: [], pot })
		const error = { issues: [{ path: ["pot", 0, "amount"], message: "Enter an amount." }] }
		expect(workProblemOf(error, body).row).toBe("pot-partner")
		expect(workProblemOf({ issues: [{ path: ["people"], message: "No." }] }, body).row).toBeNull()
		expect(workProblemOf({ issues: [{ path: ["tax"], message: "No." }] }, body).row).toBeNull()
	})
})

describe("a CLI refusal on a Work save", () => {
	test("maps document.flows.1 to the second Flow's row", () => {
		const body = coupleBody()
		const written = workWrittenOf(body)
		const failure: ErrorBody = {
			code: "invalid_input",
			exitCode: 2,
			message: "The CLI says no.",
			path: "document.flows.1.amount",
		}
		expect(setupRefusal(failure, null, written).row).toBe("in-4")
		expect(setupRefusal(failure, null, written).fromCli).toBe(true)
	})

	test("names the row the document builder gives it in its own order", () => {
		const written = workWrittenOf(coupleBody())
		expect(written.plan.flows.map((flow) => flow.id)).toEqual(["in-1", "in-4", "out-2", "out-3"])
	})
})
