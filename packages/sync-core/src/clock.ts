import { SyncError } from "./errors"

/** A hybrid logical clock as stored: 12 hex digits of milliseconds, 4 of a counter, 16 of a device id. */
export type Clock = string

/** The three parts of a clock, as `parseClock` reads them. */
export type ParsedClock = { readonly ms: number; readonly counter: number; readonly device: string }

/** The outcome of `receive`: the device's new clock, or a refusal that leaves its clock unchanged. */
export type Receive =
	| { readonly accepted: true; readonly local: Clock }
	| { readonly accepted: false; readonly reason: "clock-ahead" }

/** A change whose clock is more than this many milliseconds ahead of the device is refused (ADR 0006, decision 5). */
export const MAX_AHEAD_MS = 86_400_000

const MAX_MS = 2 ** 48 - 1
const MAX_COUNTER = 0xffff
const CLOCK_PATTERN = /^([0-9a-f]{12})([0-9a-f]{4})([0-9a-f]{16})$/
const DEVICE_PATTERN = /^[0-9a-f]{16}$/

/** True for text in the clock format. Anything else, including a value that is not a string, is false. */
export function isClock(text: unknown): text is Clock {
	return typeof text === "string" && CLOCK_PATTERN.test(text)
}

/** Reads a clock into its milliseconds, counter and device id. Throws `invalid-clock` on any other value. */
export function parseClock(text: Clock): ParsedClock {
	const match = isClock(text) ? CLOCK_PATTERN.exec(text) : null
	if (match === null) throw new SyncError("invalid-clock", "a clock is 32 lowercase hex characters")
	return {
		ms: Number.parseInt(match[1] ?? "", 16),
		counter: Number.parseInt(match[2] ?? "", 16),
		device: match[3] ?? "",
	}
}

/** Writes a clock from its parts. Throws `invalid-clock` when a part is out of its range. */
export function formatClock({ ms, counter, device }: ParsedClock): Clock {
	if (!Number.isSafeInteger(ms) || ms < 0 || ms > MAX_MS) {
		throw new SyncError("invalid-clock", "a clock's milliseconds must fit 48 bits")
	}
	if (!Number.isSafeInteger(counter) || counter < 0 || counter > MAX_COUNTER) {
		throw new SyncError("invalid-clock", "a clock's counter must fit 16 bits")
	}
	if (!DEVICE_PATTERN.test(device)) {
		throw new SyncError("invalid-clock", "a device id is 16 lowercase hex characters")
	}
	return `${ms.toString(16).padStart(12, "0")}${counter.toString(16).padStart(4, "0")}${device}`
}

/** Orders two clocks: a plain string comparison, so every device picks the same winner. */
export function compareClocks(a: Clock, b: Clock): -1 | 0 | 1 {
	if (a < b) return -1
	if (a > b) return 1
	return 0
}

/**
 * The clock a device writes for a local edit at `nowMs`. It is greater than `local` and at least
 * `nowMs`, and it keeps the device id `local` carries, so a device passes its own last clock.
 * A counter at its maximum carries into the milliseconds.
 */
export function tick(local: Clock, nowMs: number): Clock {
	assertMillis(nowMs)
	const last = parseClock(local)
	if (nowMs > last.ms) return formatClock({ ms: nowMs, counter: 0, device: last.device })
	if (last.counter < MAX_COUNTER) return formatClock({ ...last, counter: last.counter + 1 })
	return formatClock({ ms: last.ms + 1, counter: 0, device: last.device })
}

/**
 * Accepts a clock another device wrote. A clock more than 24 hours ahead of `nowMs` is refused and
 * `local` does not move. Otherwise the device moves to the greater of its clock and `remote`, by
 * milliseconds and counter, and keeps its own device id, so its later ticks never repeat another
 * device's clock.
 */
export function receive(local: Clock, remote: Clock, nowMs: number): Receive {
	assertMillis(nowMs)
	const seen = parseClock(remote)
	if (seen.ms > nowMs + MAX_AHEAD_MS) return { accepted: false, reason: "clock-ahead" }
	const mine = parseClock(local)
	const ahead = seen.ms > mine.ms || (seen.ms === mine.ms && seen.counter > mine.counter)
	const newest = ahead ? seen : mine
	return {
		accepted: true,
		local: formatClock({ ms: newest.ms, counter: newest.counter, device: mine.device }),
	}
}

function assertMillis(nowMs: number): void {
	if (!Number.isSafeInteger(nowMs) || nowMs < 0 || nowMs > MAX_MS) {
		throw new SyncError("invalid-input", "the current time must be whole milliseconds")
	}
}
