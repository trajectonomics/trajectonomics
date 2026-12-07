import { formatClock } from "../../src/index"
import { casesOf } from "./ops"

const PHONE = "0123456789abcdef"
const LAPTOP = "fedcba9876543210"
const DAY_MS = 86_400_000
const NOW_MS = Date.UTC(2026, 11, 7)
const at = (ms: number, counter: number, device: string): string =>
	formatClock({ ms, counter, device })

/** The clock vectors: ticks, the 24-hour refusal, and parsing. */
export async function clockCases() {
	return casesOf([
		[
			"a tick at a later millisecond starts counting again at zero",
			"clock-tick",
			{ local: at(1_000, 3, PHONE), nowMs: 5_000 },
		],
		[
			"a tick in the same millisecond counts up",
			"clock-tick",
			{ local: at(1_000, 3, PHONE), nowMs: 1_000 },
		],
		[
			"a counter at its maximum carries into the milliseconds",
			"clock-tick",
			{ local: at(1_000, 0xffff, PHONE), nowMs: 1_000 },
		],
		[
			"a clock exactly 24 hours ahead is accepted",
			"clock-receive",
			{ local: at(1_000, 0, PHONE), remote: at(1_000 + DAY_MS, 0, LAPTOP), nowMs: 1_000 },
		],
		[
			"a clock more than 24 hours ahead is refused",
			"clock-receive",
			{ local: at(1_000, 0, PHONE), remote: at(1_000 + DAY_MS + 1, 0, LAPTOP), nowMs: 1_000 },
		],
		[
			"a clock set to 2099 is refused",
			"clock-receive",
			{ local: at(NOW_MS, 0, PHONE), remote: at(Date.UTC(2099, 0, 1), 0, LAPTOP), nowMs: NOW_MS },
		],
		[
			"a clock that is behind moves nothing, and keeps the device's own id",
			"clock-receive",
			{ local: at(5_000, 2, PHONE), remote: at(4_000, 9, LAPTOP), nowMs: 5_000 },
		],
		[
			"a clock with the same millisecond and a higher remote counter is adopted, with the device's own id",
			"clock-receive",
			{ local: at(1_000, 2, PHONE), remote: at(1_000, 5, LAPTOP), nowMs: 1_000 },
			"Same millisecond, so the counter decides: 5 beats 2. The device keeps its own id (PHONE), so its later ticks never repeat the laptop's clock. Result: 1000 ms, counter 5, PHONE.",
		],
		[
			"a clock with the same millisecond and a lower remote counter moves nothing",
			"clock-receive",
			{ local: at(1_000, 2, PHONE), remote: at(1_000, 1, LAPTOP), nowMs: 1_000 },
			"Same millisecond and a counter of 1, which is behind the device's 2, so the device's own clock is unchanged.",
		],
		[
			"a clock reads back into its milliseconds, counter and device",
			"clock-parse",
			{ clock: at(0x1234, 0xabcd, PHONE) },
		],
		["a text that is not a clock is refused", "clock-parse", { clock: "not-a-clock" }],
		[
			"parseClock refuses a number, not text, as a clock",
			"clock-parse",
			{ clock: 5 },
			"parseClock takes only text in the clock format, so a number is invalid-clock (ADR 0006, decision 5).",
		],
	])
}
