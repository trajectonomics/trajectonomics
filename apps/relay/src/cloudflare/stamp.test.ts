import { expect, test } from "bun:test"
import { isNewerStamp } from "./stamp"

test("no stored stamp is always older than an incoming one", () => {
	expect(isNewerStamp(undefined, { epoch: 0, clock: 0 })).toBe(true)
})

test("an equal stamp is not newer, so a repeated delivery changes nothing", () => {
	expect(isNewerStamp({ epoch: 0, clock: 5 }, { epoch: 0, clock: 5 })).toBe(false)
})

test("an older clock in the same epoch is not newer", () => {
	expect(isNewerStamp({ epoch: 0, clock: 5 }, { epoch: 0, clock: 4 })).toBe(false)
})

test("a newer clock in the same epoch is newer", () => {
	expect(isNewerStamp({ epoch: 0, clock: 5 }, { epoch: 0, clock: 6 })).toBe(true)
})

test("a newer epoch is newer even with a lower clock, since a restore restarts the clock", () => {
	expect(isNewerStamp({ epoch: 1, clock: 9 }, { epoch: 2, clock: 1 })).toBe(true)
})

test("an older epoch is not newer, even with a higher clock", () => {
	expect(isNewerStamp({ epoch: 2, clock: 1 }, { epoch: 1, clock: 9 })).toBe(false)
})
