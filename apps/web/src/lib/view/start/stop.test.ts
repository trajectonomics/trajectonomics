import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { setupBody } from "../../edit/setup-fixtures.test-support"
import { REFERENCE, UNREACHABLE } from "../fi/fixtures.test-support"
import {
	ageAtMonthEnd,
	earnsFromWork,
	fiStopAge,
	minStopAge,
	stopChoices,
	stopDefault,
	stopMonth,
} from "./stop"
import { holderOf } from "./you"

const HOLDER = holderOf(setupBody().people)!
const COUPLE = coupleBody()

/** A reachable FI answer with the holder's age on its date. */
function reachable(fiDate: string, age: number) {
	return { reachable: true as const, fiDate, reference: REFERENCE, ages: [{ person: "me", age }] }
}

describe("stopMonth", () => {
	test("states the end of the birth month in the born year plus the age", () => {
		expect(stopMonth("2003-06", 33)).toBe("2036-06")
	})

	test("starts at the first age whose month is not before the As-of's month", () => {
		expect(minStopAge("2003-06", "2026-11-30")).toBe(24)
		expect(minStopAge("2003-06", "2026-06-01")).toBe(23)
	})
})

describe("ageAtMonthEnd", () => {
	test("turns the age at the end of the birth month, and a month before it is one younger", () => {
		expect(ageAtMonthEnd("2002-03", "2036-06")).toBe(34)
		expect(ageAtMonthEnd("2002-09", "2036-06")).toBe(33)
		expect(ageAtMonthEnd("2003-06", "2036-06")).toBe(33)
	})
})

describe("fiStopAge", () => {
	test("takes the first age at or after the FI date, from the CLI's own age on it", () => {
		expect(fiStopAge(reachable("2036-03-01", 32), "2003-06")).toBe(33)
	})

	test("keeps the age when the FI date falls in the birth month", () => {
		expect(fiStopAge(reachable("2036-06-01", 32), "2003-06")).toBe(33)
		expect(fiStopAge(reachable("2036-06-01", 33), "2003-06")).toBe(33)
	})

	test("answers null when the CLI reaches no FI date or names no me", () => {
		expect(fiStopAge(UNREACHABLE.insufficientMoney, "2003-06")).toBeNull()
		expect(fiStopAge({ ...reachable("2036-03-01", 32), ages: [] }, "2003-06")).toBeNull()
	})
})

describe("stopChoices", () => {
	test("offers min to life minus one, labelled with the month", () => {
		const choices = stopChoices(HOLDER, "2026-11-30", null)
		expect(choices[0]?.age).toBe(24)
		expect(choices.at(-1)?.age).toBe(89)
		expect(choices.find((choice) => choice.age === 33)?.label).toBe("33 · Jun 2036")
	})

	test("keeps a stored age that has passed first, marked, and one past life last", () => {
		const passed = stopChoices(HOLDER, "2026-11-30", 20)
		expect(passed[0]).toEqual({ age: 20, label: "20 · passed", out: "passed" })
		const pastLife = stopChoices(HOLDER, "2026-11-30", 95)
		expect(pastLife.at(-1)).toEqual({
			age: 95,
			label: "95 · after your plan ends",
			out: "pastLife",
		})
	})

	test("is empty when the plan ends before any stop age", () => {
		expect(stopChoices({ ...HOLDER, lifeExpectancy: 10 }, "2026-11-30", null)).toEqual([])
	})
})

describe("stopDefault", () => {
	const choices = stopChoices(HOLDER, "2026-11-30", null)

	test("lets a stored age win, then the FI age, then 60 clamped to the range", () => {
		expect(stopDefault(choices, 55, 33)).toBe(55)
		expect(stopDefault(choices, null, 33)).toBe(33)
		expect(stopDefault(choices, null, 200)).toBe(60)
	})

	test("clamps 60 to the first or last choice, and answers null with no choice", () => {
		const late = stopChoices(HOLDER, "2070-01-01", null)
		expect(stopDefault(late, null, null)).toBe(67)
		const short = stopChoices({ ...HOLDER, lifeExpectancy: 26 }, "2026-11-30", null)
		expect(stopDefault(short, null, null)).toBe(25)
		expect(stopDefault([], null, null)).toBeNull()
	})
})

describe("earnsFromWork", () => {
	test("reads an earned income owned by the person or shared, and ignores an unearned one", () => {
		expect(earnsFromWork(COUPLE, "me")).toBe(true)
		expect(earnsFromWork(COUPLE, "partner")).toBe(true)
		const shared = coupleBody({ incomes: [{ ...COUPLE.incomes[0]!, owner: "shared" }] })
		expect(earnsFromWork(shared, "partner")).toBe(true)
		expect(
			earnsFromWork(coupleBody({ incomes: [{ ...COUPLE.incomes[0]!, earned: false }] }), "me"),
		).toBe(false)
	})
})
