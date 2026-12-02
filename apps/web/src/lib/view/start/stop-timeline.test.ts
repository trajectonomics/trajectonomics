import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { stopTimeline, type TimelineAdult, type TimelineInput } from "./stop-timeline"
import { type ScenePerson, scenePeople } from "./you-scene"

const BODY = coupleBody()
const PEOPLE = scenePeople(BODY.people, BODY.people, "2026-11-30")
const HOLDER = PEOPLE.find((person) => person.role === "holder")!
const PARTNER = PEOPLE.find((person) => person.role === "partner")!

/** One timeline adult, from the couple's own answers unless the test states another. */
function adult(person: ScenePerson, overrides: Partial<TimelineAdult> = {}): TimelineAdult {
	const source = BODY.people.find((one) => one.id === person.id)!
	return {
		person,
		born: source.born,
		lifeExpectancy: source.lifeExpectancy,
		lifeEnd: null,
		earns: true,
		...overrides,
	}
}

/** The couple's timeline, with the stop and the CLI's marks the test states. */
function input(overrides: Partial<TimelineInput> = {}): TimelineInput {
	return {
		asOf: "2026-11-30",
		adults: [adult(HOLDER, { lifeEnd: "2093-06-30" }), adult(PARTNER, { lifeEnd: "2087-03-31" })],
		stop: { age: 33, month: "2036-06", fromCli: false },
		fi: { month: "2036-03" },
		runsOut: null,
		horizon: null,
		...overrides,
	}
}

describe("the timeline's axis", () => {
	test("runs from Today at 0 to the latest adult end at 100", () => {
		const timeline = stopTimeline(input())
		expect(timeline.below[0]).toMatchObject({ key: "today", label: "Today", x: 0 })
		expect(timeline.lanes[0]?.end).toBe(100)
		expect(timeline.lanes[1]?.end).toBeLessThan(100)
	})

	test("drops a mark outside the axis, such as an FI month past every life", () => {
		const timeline = stopTimeline(input({ fi: { month: "2099-01" } }))
		expect(timeline.below.map((mark) => mark.key)).toEqual(["today"])
	})

	test("puts the holder first and the partner second", () => {
		expect(stopTimeline(input()).lanes.map((lane) => lane.id)).toEqual(["me", "partner"])
	})
})

describe("the timeline's lanes", () => {
	test("draws work to the stop and free to the end for an earner", () => {
		const lane = stopTimeline(input()).lanes[0]!
		expect(lane.segments[0]).toMatchObject({ kind: "work", left: 0 })
		expect(lane.segments[0]?.width).toBeGreaterThan(0)
		expect(lane.segments[1]).toMatchObject({ kind: "free-solid" })
	})

	test("draws one open track for a person who earns nothing", () => {
		const timeline = stopTimeline(
			input({ adults: [adult(HOLDER, { earns: false, lifeEnd: null })] }),
		)
		expect(timeline.lanes[0]?.segments).toEqual([
			expect.objectContaining({ kind: "empty", left: 0 }),
		])
	})

	test("fills the free segment solid when the CLI's stop lasts, and open while typing before the FI month", () => {
		expect(stopTimeline(input({ fi: { month: "2040-01" } })).lanes[0]?.segments[1]?.kind).toBe(
			"free-open",
		)
		expect(stopTimeline(input()).lanes[0]?.segments[1]?.kind).toBe("free-solid")
		const cli = stopTimeline(
			input({ stop: { age: 33, month: "2036-06", fromCli: true }, runsOut: null }),
		)
		expect(cli.lanes[0]?.segments[1]?.kind).toBe("free-solid")
		const noFi = stopTimeline(
			input({ stop: { age: 33, month: "2036-06", fromCli: true }, runsOut: null, fi: null }),
		)
		expect(noFi.lanes[0]?.segments[1]?.kind).toBe("free-solid")
	})

	test("cuts the free segment at the CLI's run-out", () => {
		const timeline = stopTimeline(
			input({
				stop: { age: 33, month: "2036-06", fromCli: true },
				runsOut: "2040-01-31",
			}),
		)
		expect(timeline.lanes[0]?.segments.map((segment) => segment.kind)).toEqual([
			"work",
			"free-solid",
			"free-after",
		])
	})

	test("fills a lane whole when the run-out comes after that lane's own end", () => {
		const timeline = stopTimeline(
			input({
				stop: { age: 33, month: "2036-06", fromCli: true },
				runsOut: "2090-01-31",
			}),
		)
		expect(timeline.lanes[0]?.segments.map((segment) => segment.kind)).toEqual([
			"work",
			"free-solid",
			"free-after",
		])
		const partner = timeline.lanes[1]!
		expect(partner.segments.map((segment) => segment.kind)).toEqual(["work", "free-solid"])
		const free = partner.segments[1]!
		expect(Math.abs(free.left + free.width - partner.end)).toBeLessThanOrEqual(0.2)
	})

	test("badges the stop line with the partner's age there, and not when their end comes first", () => {
		expect(stopTimeline(input()).lanes[1]?.badge).toBe("34")
		const short = stopTimeline(
			input({
				adults: [
					adult(HOLDER, { lifeEnd: "2093-06-30" }),
					adult(PARTNER, { lifeEnd: "2030-01-31" }),
				],
			}),
		)
		expect(short.lanes[1]?.badge).toBeNull()
	})
})

describe("the timeline's labels and words", () => {
	test("aligns a label left near 0, centred at 50 and right near 100", () => {
		const timeline = stopTimeline(
			input({
				asOf: "2030-01-01",
				adults: [adult(HOLDER, { lifeEnd: "2030-11-30" })],
				stop: { age: 30, month: "2030-02", fromCli: false },
				fi: null,
			}),
		)
		expect(timeline.stopMark?.align).toBe("left")
		const centre = stopTimeline(
			input({
				asOf: "2030-01-01",
				adults: [adult(HOLDER, { lifeEnd: "2030-11-30" })],
				stop: { age: 30, month: "2030-06", fromCli: false },
				fi: null,
			}),
		)
		expect(centre.stopMark?.align).toBe("center")
		const right = stopTimeline(
			input({
				asOf: "2030-01-01",
				adults: [adult(HOLDER, { lifeEnd: "2030-11-30" })],
				stop: { age: 30, month: "2030-10", fromCli: false },
				fi: null,
			}),
		)
		expect(right.stopMark?.align).toBe("right")
	})

	test("words the strip and the summary from the stop and each lane's end", () => {
		const timeline = stopTimeline(input())
		expect(timeline.strip).toBe("Stop at 33 · Jun 2036")
		expect(timeline.summary[0]).toBe("Ploy: work until 33, Jun 2036; plan to 90, 2093.")
		expect(timeline.summary).toContain("Your money lasts if you stop from Mar 2036.")
	})

	test("states the sentence only after a save, from the run-out, the horizon, or both", () => {
		expect(stopTimeline(input()).sentence).toBeNull()
		const ran = stopTimeline(
			input({
				stop: { age: 33, month: "2036-06", fromCli: true },
				runsOut: "2040-01-31",
			}),
		)
		expect(ran.sentence).toBe("Runs out in Jan 2040. A later stop age is the next thing to try.")
		const atLeast = stopTimeline(
			input({ stop: { age: 33, month: "2036-06", fromCli: true }, horizon: "2053-12-31" }),
		)
		expect(atLeast.sentence).toBe("Your money lasts at least to 2053.")
		const covered = stopTimeline(
			input({ stop: { age: 33, month: "2036-06", fromCli: true }, horizon: "2100-12-31" }),
		)
		expect(covered.sentence).toBe("Your money lasts to 2093.")
	})
})
