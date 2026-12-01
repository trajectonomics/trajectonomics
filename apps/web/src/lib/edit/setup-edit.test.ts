import { describe, expect, test } from "bun:test"
import { coupleBody } from "./setup-couple-fixtures.test-support"
import { setupEditSchema } from "./setup-edit"
import { setupBody } from "./setup-fixtures.test-support"

/** The path the first refusal names. */
function pathOf(body: Record<string, unknown>): PropertyKey[] | undefined {
	const parsed = setupEditSchema.safeParse(body)
	return parsed.success ? undefined : parsed.error.issues[0]?.path
}

/** Whether the schema refuses a body that changes one field of the single person's answers. */
function refused(patch: Record<string, unknown>): boolean {
	return !setupEditSchema.safeParse({ ...setupBody(), ...patch }).success
}

describe("the save-setup body", () => {
	test("takes the answers, and refuses any field it does not name", () => {
		expect(setupEditSchema.safeParse(setupBody()).success).toBe(true)
		expect(setupEditSchema.safeParse(coupleBody()).success).toBe(true)
		expect(refused({ surprise: true })).toBe(true)
		expect(refused({ plan: "--help" })).toBe(true)
	})

	test("a total of 0 is refused at the row's amount, for an income and a cost", () => {
		const base = setupBody()
		for (const amount of ["0", "0.00"]) {
			const income = { ...base.incomes[0], amount }
			expect(pathOf({ ...base, incomes: [income, ...base.incomes.slice(1)] })).toEqual([
				"incomes",
				0,
				"amount",
			])
			const cost = { ...base.costs[0], amount }
			expect(pathOf({ ...base, costs: [cost, ...base.costs.slice(1)] })).toEqual([
				"costs",
				0,
				"amount",
			])
		}
	})

	test("a malformed amount is refused, never thrown", () => {
		const base = setupBody()
		for (const amount of ["25k", "500 00", ""]) {
			const income = { ...base.incomes[0], amount }
			const parsed = (): boolean =>
				setupEditSchema.safeParse({ ...base, incomes: [income, ...base.incomes.slice(1)] }).success
			expect(parsed).not.toThrow()
			expect(parsed()).toBe(false)
			const pot = { person: "me", amount }
			expect(() => setupEditSchema.safeParse({ ...base, pot: [pot] })).not.toThrow()
			expect(setupEditSchema.safeParse({ ...base, pot: [pot] }).success).toBe(false)
		}
	})

	test("shared is refused without a partner, on an income, a cost and an Account", () => {
		const base = setupBody()
		expect(pathOf({ ...base, incomes: [{ ...base.incomes[0], owner: "shared" }] })).toEqual([
			"incomes",
			0,
			"owner",
		])
		expect(pathOf({ ...base, costs: [{ ...base.costs[0], owner: "shared" }] })).toEqual([
			"costs",
			0,
			"owner",
		])
		expect(
			pathOf({
				...base,
				accountOwners: [{ account: "01a22d16-ac9e-70fa-9605-93382313e302", person: "shared" }],
			}),
		).toEqual(["accountOwners", 0, "person"])
	})

	test("an owner names an adult, and an until names a dependent", () => {
		const base = setupBody()
		expect(pathOf({ ...base, incomes: [{ ...base.incomes[0], owner: "partner" }] })).toEqual([
			"incomes",
			0,
			"owner",
		])
		for (const person of ["dep-9", "me"]) {
			expect(
				pathOf({ ...base, costs: [{ ...base.costs[0], until: { person, age: 22 } }] }),
			).toEqual(["costs", 0, "until", "person"])
		}
	})

	test("an Account's owner is stated once", () => {
		const account = "01a22d16-ac9e-70fa-9605-93382313e302"
		const entry = { account, person: "me" }
		const body = { ...setupBody(), accountOwners: [entry, entry] }
		expect(pathOf(body)).toEqual(["accountOwners", 1, "account"])
	})

	test("an amount is capped at the CLI's own limit, for an income, a cost and the pot", () => {
		const base = setupBody()
		expect(
			pathOf({ ...base, incomes: [{ ...base.incomes[0], amount: "90071992547409.91" }] }),
		).toBeUndefined()
		for (const amount of ["90071992547409.92", "999999999999999999999"]) {
			expect(pathOf({ ...base, incomes: [{ ...base.incomes[0], amount }] })).toEqual([
				"incomes",
				0,
				"amount",
			])
			expect(pathOf({ ...base, costs: [{ ...base.costs[0], amount }] })).toEqual([
				"costs",
				0,
				"amount",
			])
			expect(pathOf({ ...base, pot: [{ person: "me", amount }] })).toEqual(["pot", 0, "amount"])
		}
	})

	test("married is refused without a partner, and one partner at most is taken", () => {
		expect(pathOf({ ...setupBody(), married: true })).toEqual(["married"])
		const employee = {
			id: "partner",
			name: "Ton",
			role: "partner",
			born: "2002-03",
			lifeExpectancy: 85,
		}
		expect(
			refused({ people: [...setupBody().people, employee, { ...employee, name: "Two" }] }),
		).toBe(true)
		expect(refused({ people: [setupBody().people[1]] })).toBe(true)
	})

	test("a duplicate in-N or out-N id is refused at the row that repeats it", () => {
		const base = setupBody()
		expect(pathOf({ ...base, incomes: [base.incomes[0], base.incomes[0]] })).toEqual([
			"incomes",
			1,
			"id",
		])
		expect(pathOf({ ...base, costs: [base.costs[0], base.costs[0]] })).toEqual(["costs", 1, "id"])
	})

	test("a pot entry belongs to an adult, once, with an amount of 0 or more", () => {
		const base = setupBody()
		expect(pathOf({ ...base, pot: [{ person: "dep-1", amount: "1" }] })).toEqual([
			"pot",
			0,
			"person",
		])
		expect(
			pathOf({
				...base,
				pot: [
					{ person: "me", amount: "1" },
					{ person: "me", amount: "2" },
				],
			}),
		).toEqual(["pot", 1, "person"])
		expect(refused({ ...base, pot: [{ person: "me", amount: "-1" }] })).toBe(true)
		expect(refused({ ...base, pot: [{ person: "me", amount: "1.500" }] })).toBe(true)
	})

	test("a dependent states no gender or work, because it has no outfit and no pay row", () => {
		const base = setupBody()
		expect(refused({ people: [base.people[0], { ...base.people[1], gender: "woman" }] })).toBe(true)
		expect(refused({ people: [base.people[0], { ...base.people[1], work: "student" }] })).toBe(true)
	})

	test("a stop age or a cost's end age already passed at the As-of is refused before anything is written", () => {
		const base = setupBody()
		// The holder is born 2003-06 and the As-of is 2026-12-01: age 23 ended in June, age 24 is next June.
		expect(pathOf({ ...base, stopAge: 23 })).toEqual(["stopAge"])
		expect(refused({ stopAge: 24 })).toBe(false)
		// The As-of month itself has not passed: an age reached in December 2026 is kept.
		const december = { ...base.people[0], born: "2003-12" }
		expect(refused({ people: [december, ...base.people.slice(1)], stopAge: 23 })).toBe(false)
		// The child is born 2021-06: age 5 ended in June 2026, age 6 is next June.
		const cost = base.costs[0]
		if (cost === undefined) throw new Error("the fixture has a cost")
		const at = (age: number) => [
			{ ...cost, until: { person: "dep-1", age } },
			...base.costs.slice(1),
		]
		expect(pathOf({ ...base, costs: at(5) })).toEqual(["costs", 0, "until", "age"])
		expect(refused({ costs: at(6) })).toBe(false)
	})

	test("a create states neither hash and an update states both", () => {
		const hash = `jcs1:sha256:${"0123456789abcdef".repeat(4)}`
		expect(refused({ expect: { contentHash: hash, householdHash: hash } })).toBe(false)
		expect(pathOf({ ...setupBody(), expect: { contentHash: hash, householdHash: null } })).toEqual([
			"expect",
			"householdHash",
		])
		expect(refused({ expect: { contentHash: null, householdHash: hash } })).toBe(true)
		expect(refused({ expect: { contentHash: null } })).toBe(true)
	})
})
