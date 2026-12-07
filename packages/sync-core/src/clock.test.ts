import { describe, expect, test } from "bun:test"
import { codeOf } from "../scripts/test-support"
import { compareClocks, formatClock, parseClock, receive, tick } from "./index"

const PHONE = "0123456789abcdef"
const LAPTOP = "fedcba9876543210"
const DAY_MS = 86_400_000
const at = (ms: number, counter: number, device: string) => formatClock({ ms, counter, device })

describe("a hybrid logical clock", () => {
	test("is 12 hex digits of milliseconds, 4 of a counter and 16 of a device id, in lowercase", () => {
		const clock = at(0x1234, 0xabcd, PHONE)
		expect(clock).toBe(`000000001234abcd${PHONE}`)
		expect(clock).toHaveLength(32)
		expect(parseClock(clock)).toEqual({ ms: 0x1234, counter: 0xabcd, device: PHONE })
	})

	test("compares as a plain string, so the later millisecond wins before the counter", () => {
		expect(compareClocks(at(1, 0xffff, PHONE), at(2, 0, LAPTOP))).toBe(-1)
		expect(compareClocks(at(2, 1, PHONE), at(2, 0, LAPTOP))).toBe(1)
		expect(compareClocks(at(2, 1, PHONE), at(2, 1, PHONE))).toBe(0)
	})

	test("refuses text that is not 32 lowercase hex characters in the clock format", () => {
		const good = at(5, 5, PHONE)
		expect(codeOf(() => parseClock(good.toUpperCase()))).toBe("invalid-clock")
		expect(codeOf(() => parseClock(good.slice(1)))).toBe("invalid-clock")
		expect(codeOf(() => parseClock(`${good}0`))).toBe("invalid-clock")
		expect(codeOf(() => parseClock(`${good.slice(0, 31)}g`))).toBe("invalid-clock")
	})

	test("refuses a value that is not text, so a number or null is never read as a clock", () => {
		expect(codeOf(() => parseClock(5 as unknown as string))).toBe("invalid-clock")
		expect(codeOf(() => parseClock(null as unknown as string))).toBe("invalid-clock")
		expect(codeOf(() => parseClock(undefined as unknown as string))).toBe("invalid-clock")
	})

	test("refuses a part that does not fit its field when it is written", () => {
		expect(codeOf(() => at(2 ** 48, 0, PHONE))).toBe("invalid-clock")
		expect(codeOf(() => at(-1, 0, PHONE))).toBe("invalid-clock")
		expect(codeOf(() => at(1.5, 0, PHONE))).toBe("invalid-clock")
		expect(codeOf(() => at(1, 0x10000, PHONE))).toBe("invalid-clock")
		expect(codeOf(() => at(1, -1, PHONE))).toBe("invalid-clock")
		expect(codeOf(() => at(1, 0, PHONE.slice(1)))).toBe("invalid-clock")
		expect(codeOf(() => at(1, 0, PHONE.toUpperCase()))).toBe("invalid-clock")
	})
})

describe("tick, a clock for a local edit", () => {
	test("is at least the current time and greater than the last clock", () => {
		const last = at(1_000, 3, PHONE)
		const next = tick(last, 5_000)
		expect(parseClock(next)).toEqual({ ms: 5_000, counter: 0, device: PHONE })
		expect(compareClocks(next, last)).toBe(1)
	})

	test("counts up within one millisecond, and keeps the device's own id", () => {
		expect(tick(at(1_000, 3, PHONE), 1_000)).toBe(at(1_000, 4, PHONE))
		expect(tick(at(1_000, 3, PHONE), 999)).toBe(at(1_000, 4, PHONE))
	})

	test("carries a counter at its maximum into the milliseconds", () => {
		const next = tick(at(1_000, 0xffff, PHONE), 1_000)
		expect(parseClock(next)).toEqual({ ms: 1_001, counter: 0, device: PHONE })
		expect(compareClocks(next, at(1_000, 0xffff, PHONE))).toBe(1)
	})

	test("refuses a current time that is not whole milliseconds in range", () => {
		expect(codeOf(() => tick(at(1, 0, PHONE), -1))).toBe("invalid-input")
		expect(codeOf(() => tick(at(1, 0, PHONE), 0.5))).toBe("invalid-input")
		expect(codeOf(() => tick(at(1, 0, PHONE), 2 ** 48))).toBe("invalid-input")
	})
})

describe("receive, a clock another device wrote", () => {
	test("moves the device forward to a newer clock, and keeps the device's own id", () => {
		const result = receive(at(1_000, 0, PHONE), at(1_200, 7, LAPTOP), 1_100)
		expect(result).toEqual({ accepted: true, local: at(1_200, 7, PHONE) })
	})

	test("does not move the device back for an older clock", () => {
		const result = receive(at(1_000, 5, PHONE), at(900, 9, LAPTOP), 1_100)
		expect(result).toEqual({ accepted: true, local: at(1_000, 5, PHONE) })
	})

	test("keeps the device's id when the clocks are equal, so the next tick is unique", () => {
		const result = receive(at(1_000, 5, PHONE), at(1_000, 5, LAPTOP), 1_000)
		expect(result).toEqual({ accepted: true, local: at(1_000, 5, PHONE) })
	})

	test("refuses a clock more than 24 hours ahead, and the device's clock does not move", () => {
		const local = at(1_000, 2, PHONE)
		const result = receive(local, at(1_000 + DAY_MS + 1, 0, LAPTOP), 1_000)
		expect(result).toEqual({ accepted: false, reason: "clock-ahead" })
	})

	test("accepts a clock exactly 24 hours ahead", () => {
		const result = receive(at(1_000, 0, PHONE), at(1_000 + DAY_MS, 0, LAPTOP), 1_000)
		expect(result.accepted).toBe(true)
	})

	test("refuses a clock set to 2099 whatever the device's own time", () => {
		const year2099 = Date.UTC(2099, 0, 1)
		const result = receive(at(1_000, 0, PHONE), at(year2099, 0, LAPTOP), 1_700_000_000_000)
		expect(result).toEqual({ accepted: false, reason: "clock-ahead" })
	})

	test("refuses a current time that is not whole milliseconds in range", () => {
		expect(codeOf(() => receive(at(1, 0, PHONE), at(1, 0, LAPTOP), -1))).toBe("invalid-input")
	})
})
