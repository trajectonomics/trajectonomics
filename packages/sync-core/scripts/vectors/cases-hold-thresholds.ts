import { pull, run } from "./hold-runs"
import { casesOf } from "./ops"

/** The thresholds: 500 deletes, 20% of the held records, and what creates do. */
export async function holdThresholdsCases() {
	return casesOf([
		[
			"500 deletes from one author out of 100,000 held records are not held",
			"should-hold",
			pull(100_000, [run("somchai-phone", "delete", 500)]),
			"500 is not more than 500, and 500 * 5 = 2,500 is not more than 100,000, so nothing is held.",
		],
		[
			"501 deletes from one author are held",
			"should-hold",
			pull(100_000, [run("somchai-phone", "delete", 501)]),
			"501 is more than 500, so the author is held, whatever the held count.",
		],
		[
			"20 changes out of 100 held records are exactly 20%, so not held",
			"should-hold",
			pull(100, [run("phone", "change", 20)]),
			"The rule is more than 20%: 20 * 5 = 100 is not more than 100.",
		],
		[
			"21 changes out of 100 held records are more than 20%, so held",
			"should-hold",
			pull(100, [run("phone", "change", 21)]),
			"21 * 5 = 105 is more than 100.",
		],
		[
			"creates never count: 1,000 creates against 100 held records hold nothing",
			"should-hold",
			pull(100, [run("importer", "create", 1_000)]),
			"A create is a record the device does not hold, and adding can't destroy anything (ADR 0002, decision 4).",
		],
	])
}
