import { describe, expect, test } from "bun:test"
import type { SetupEdit } from "../../edit/setup-edit"
import { taxedBody, taxedCoupleBody } from "../../edit/setup-tax-fixtures.test-support"
import type { IncomeDraft } from "./work"
import { bodyWithWork } from "./work-body"
import { withJob } from "./work-rows"
import { taxAfterWork, taxFallsAway } from "./work-tax"

const TAXED = taxedBody()

/** One income row the test adds. */
function row(id: string, label: string, owner: "me" | "partner" | "shared"): IncomeDraft {
	return {
		id: id as `in-${number}`,
		label,
		amount: "20000",
		frequency: "monthly",
		earned: true,
		owner,
	}
}

/** The body of the taxed single's answers with the incomes and people stated. */
function after(
	incomes: readonly IncomeDraft[],
	people: readonly SetupEdit["people"][number][] = TAXED.people,
) {
	return bodyWithWork(TAXED, { people, incomes, pot: null })
}

describe("the tax after a Work save", () => {
	test("an unchanged save keeps the stored tax exactly", () => {
		expect(after(TAXED.incomes).tax).toEqual(TAXED.tax)
	})

	test("a new salary row gets the default label of its owner's job", () => {
		const next = after([...TAXED.incomes, row("in-9", "Salary", "me")])
		expect(next.tax?.labels).toEqual([
			{ flow: "in-1", label: "income.section40_1" },
			{ flow: "in-4", label: "income.section40_1" },
			{ flow: "in-9", label: "income.section40_1" },
		])
	})

	test("a shared income reads the holder's job", () => {
		const couple = taxedCoupleBody()
		const people = withJob(couple.people, "me", "freelance")
		const next = bodyWithWork(couple, {
			people,
			incomes: [...couple.incomes, row("in-9", "Salary", "shared")],
			pot: null,
		})
		expect(next.tax?.labels.at(-1)).toEqual({ flow: "in-9", label: "income.section40_2" })
	})

	test("a new row whose label changes keeps the kind it was made with", () => {
		const pay = { ...row("in-9", "Wages", "me"), kind: "pay" as const }
		const next = after([...TAXED.incomes, pay])
		expect(next.tax?.labels).toContainEqual({ flow: "in-9", label: "income.section40_1" })
		const readBack = after([...TAXED.incomes, row("in-9", "Wages", "me")])
		expect(readBack.tax).toBeNull()
	})

	test("never throws on an amount the schema refuses", () => {
		const draft = { ...row("in-9", "Salary", "me"), amount: "25k" }
		const next = { ...TAXED, incomes: [...TAXED.incomes, draft] }
		expect(() => taxAfterWork(TAXED, next, [draft])).not.toThrow()
		expect(() => taxFallsAway(TAXED, next, [draft])).not.toThrow()
	})

	test("removing one earner of a separate pair asks the Tax step again", () => {
		const couple = taxedCoupleBody()
		const remaining = couple.incomes.filter((income) => income.owner !== "me")
		const next = bodyWithWork(couple, {
			people: couple.people,
			incomes: remaining,
			pot: null,
		})
		expect(taxFallsAway(couple, next, remaining)).toBe(true)
	})

	test("keeps only the stored labels whose Flow is still an income", () => {
		const next = after([TAXED.incomes[0]!])
		expect(next.tax?.labels).toEqual([{ flow: "in-1", label: "income.section40_1" }])
	})

	test("a row whose label cannot be defaulted clears the tax, and says so before Next", () => {
		const people = withJob(TAXED.people, "me", "other")
		const next = after([...TAXED.incomes, row("in-9", "Gift", "me")], people)
		expect(next.tax).toBeNull()
		expect(taxFallsAway(TAXED, next)).toBe(true)
	})

	test("no stored tax, or no income, leaves no tax", () => {
		expect(taxAfterWork({ ...TAXED, tax: null }, { ...TAXED, tax: null })).toBeNull()
		const none = { ...TAXED, tax: TAXED.tax, incomes: [] }
		expect(taxAfterWork(none, none)).toBeNull()
		expect(taxFallsAway(TAXED, after([]))).toBe(true)
	})
})
