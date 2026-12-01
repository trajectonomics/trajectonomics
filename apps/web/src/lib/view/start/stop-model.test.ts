import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { setupBody } from "../../edit/setup-fixtures.test-support"
import { UNREACHABLE } from "../fi/fixtures.test-support"
import { STOP_FI, stopSnapshot } from "./stop-fixtures.test-support"
import { stopModel } from "./stop-model"

const BODY = coupleBody({ stopAge: 33 })
const SAVED = stopSnapshot(BODY, {
	stopDate: "2036-07-31",
	runsOut: { date: "2040-01-31", unmet: "500.00" },
})

describe("step Stop's hints", () => {
	test("states the CLI's FI month when its age is offered", () => {
		expect(stopModel(BODY, SAVED, null).hint).toBe("Your money lasts if you stop from Mar 2036.")
	})

	test("says 60 is a place to start when no stop lasts, or the FI age is past the last choice", () => {
		const unreachable = stopSnapshot(BODY, { fi: UNREACHABLE.insufficientMoney })
		expect(stopModel(BODY, unreachable, null).hint).toBe(
			"No stop age lasts to your plan's end yet. 60 is a place to start.",
		)
		const late = stopSnapshot(BODY, {
			fi: { ...STOP_FI, fiDate: "2100-03-01", ages: [{ person: "me", age: 96 }] },
		})
		expect(stopModel(BODY, late, null).hint).toBe(
			"No stop age lasts to your plan's end yet. 60 is a place to start.",
		)
	})

	test("states nothing without an FI read, and the no-work line over any FI hint", () => {
		expect(stopModel(BODY, stopSnapshot(BODY, { fi: null }), null).hint).toBeNull()
		const noIncome = coupleBody({ stopAge: 33, incomes: [] })
		expect(stopModel(noIncome, stopSnapshot(noIncome), null).hint).toBe(
			"Nobody in your plan earns from work, so nothing stops at this age.",
		)
	})
})

describe("step Stop's early warning and couple line", () => {
	test("warns before the FI month, and not at or after it", () => {
		expect(stopModel(BODY, SAVED, 30).early).toBe(
			"That's before Mar 2036. A later age keeps your money lasting.",
		)
		expect(stopModel(BODY, SAVED, 33).early).toBeNull()
		const march = coupleBody({
			stopAge: 33,
			people: coupleBody().people.map((person) =>
				person.id === "me" ? { ...person, born: "2003-03" } : person,
			),
		})
		expect(stopModel(march, SAVED, 33).early).toBeNull()
	})

	test("stops the partner in the same month at their own age", () => {
		expect(stopModel(BODY, SAVED, 33).couple).toBe("Ton stops work the same month, at 34.")
	})

	test("says the partner's plan ends first when their CLI life end is before the stop", () => {
		const short = stopSnapshot(BODY, {
			stopDate: "2036-07-31",
			lifeEnds: [{ person: "partner", on: "2030-01-01" }],
		})
		expect(stopModel(BODY, short, 33).couple).toBe("Ton's plan ends before then.")
	})

	test("says the partner's plan ends first when their end month is the stop month", () => {
		const same = stopSnapshot(BODY, {
			stopDate: "2036-06-30",
			lifeEnds: [{ person: "partner", on: "2036-06-30" }],
		})
		expect(stopModel(BODY, same, 33).couple).toBe("Ton's plan ends before then.")
	})

	test("states no couple line when the partner earns nothing", () => {
		const oneEarner = coupleBody({ stopAge: 33, incomes: [coupleBody().incomes[0]!] })
		expect(stopModel(oneEarner, SAVED, 33).couple).toBeNull()
	})

	test("names the holder's stop age, or says Your stop age without a name", () => {
		expect(stopModel(setupBody(), stopSnapshot(setupBody()), null).label).toBe("Stop working at")
		expect(stopModel(BODY, SAVED, null).label).toBe("Ploy's stop age")
		const unnamed = coupleBody({
			stopAge: 33,
			people: coupleBody().people.map((person) =>
				person.id === "me" ? { ...person, name: "" } : person,
			),
		})
		expect(stopModel(unnamed, stopSnapshot(unnamed), null).label).toBe("Your stop age")
	})
})

describe("step Stop's problems", () => {
	test("marks a stored age that has passed, and one after the plan ends", () => {
		const base = coupleBody({ stopAge: 33 })
		const passed = { ...base, stopAge: 20 }
		expect(stopModel(passed, stopSnapshot(base), null).problem).toBe(
			"This age has already passed. Pick a later one.",
		)
		const pastLife = { ...base, stopAge: 95 }
		expect(stopModel(pastLife, stopSnapshot(base), null).problem).toBe(
			"This is after your plan ends. Pick an earlier age.",
		)
	})
})

describe("step Stop's timeline", () => {
	test("uses the CLI's own stop date and run-out for an unchanged stored age", () => {
		const timeline = stopModel(BODY, SAVED, null).timeline
		expect(timeline.stopMark?.label).toBe("Stop at 33 · Jul 2036")
		expect(timeline.strip).toBe("Stop at 33 · Jul 2036")
		expect(timeline.sentence).toBe(
			"Runs out in Jan 2040. A later stop age is the next thing to try.",
		)
	})

	test("draws the chosen month while it differs from the stored age, with no sentence", () => {
		const timeline = stopModel(BODY, SAVED, 34).timeline
		expect(timeline.stopMark?.label).toBe("Stop at 34 · Jun 2037")
		expect(timeline.sentence).toBeNull()
	})
})
