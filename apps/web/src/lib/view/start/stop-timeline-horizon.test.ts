/** The Stop timeline's horizon (design PR 12 §3.2): a projection shorter than the plan says "at least". */
import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import {
	stopTimeline,
	type TimelineAdult,
	type TimelineInput,
	type TimelineLane,
} from "./stop-timeline"
import { type ScenePerson, scenePeople } from "./you-scene"

const BODY = coupleBody()
const PEOPLE = scenePeople(BODY.people, BODY.people, "2026-11-30")
const HOLDER = PEOPLE.find((person) => person.role === "holder")!
const PARTNER = PEOPLE.find((person) => person.role === "partner")!

/** One timeline adult, with the CLI's life end each one states. */
function adult(person: ScenePerson, lifeEnd: string): TimelineAdult {
	const source = BODY.people.find((one) => one.id === person.id)!
	return {
		person,
		born: source.born,
		lifeExpectancy: source.lifeExpectancy,
		lifeEnd,
		earns: true,
	}
}

/** The couple's saved timeline at the horizon the test states. */
function input(horizon: string): TimelineInput {
	return {
		asOf: "2026-11-30",
		adults: [adult(HOLDER, "2093-06-30"), adult(PARTNER, "2087-03-31")],
		stop: { age: 33, month: "2036-06", fromCli: true },
		fi: { month: "2036-03" },
		runsOut: null,
		horizon,
	}
}

/** Each lane: work, solid free, then open free, cut where the solid stops. */
function expectCut(lanes: readonly TimelineLane[]): void {
	for (const lane of lanes) {
		expect(lane.segments.map((one) => one.kind)).toEqual(["work", "free-solid", "free-open"])
		const solid = lane.segments[1]!
		const open = lane.segments[2]!
		expect(Math.abs(solid.left + solid.width - open.left)).toBeLessThanOrEqual(0.2)
		expect(open.left).toBeGreaterThan(solid.left)
		expect(open.left).toBeLessThan(lane.end)
	}
}

describe("the timeline's horizon", () => {
	test("cuts the free lane at a horizon shorter than the last life end, and says at least", () => {
		const timeline = stopTimeline(input("2056-12-31"))
		expect(timeline.sentence).toBe("Your money lasts at least to 2056.")
		expect(timeline.summary).toContain("Your money lasts at least to 2056.")
		expectCut(timeline.lanes)
	})

	test("draws every lane solid at or past the last life end", () => {
		for (const horizon of ["2093-06-30", "2099-12-31"]) {
			const timeline = stopTimeline(input(horizon))
			expect(timeline.sentence).toBe("Your money lasts to 2093.")
			expect(timeline.summary.join(" ")).not.toContain("Your money lasts at least to")
			for (const lane of timeline.lanes) {
				expect(lane.segments.map((one) => one.kind)).toEqual(["work", "free-solid"])
			}
		}
	})
})
