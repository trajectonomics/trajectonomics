import { pull, run } from "./hold-runs"
import { casesOf } from "./ops"

/** What is exempt from the hold: a numeric cause, a restore, and a first pull. */
export async function holdExemptionsCases() {
	return casesOf([
		[
			"a numeric cause exempts the change, however many there are",
			"should-hold",
			pull(100, [run("admin", "delete", 900, 12)]),
			"A delete with a log-entry number as cause is a re-sign the relay and devices accept (ADR 0002, decision 4), so it does not count.",
		],
		[
			"a restore exempts the change",
			"should-hold",
			pull(100, [run("admin", "delete", 900, "restore")]),
			"Cause \"restore\" is the owner's or admin's deliberate restore, which shows one notice instead of a hold.",
		],
		[
			"a null cause counts: it is neither a log entry nor a restore",
			"should-hold",
			pull(100, [run("admin", "change", 21, null)]),
			'Only a number or "restore" is exempt. null is anything else, so the 21 changes count and are held.',
		],
		[
			"a text cause counts, even one that looks like a number",
			"should-hold",
			pull(100, [run("admin", "change", 21, "12")]),
			'The cause "12" is text, not the number 12, so it is not a log entry and counts.',
		],
		[
			"a first pull holds nothing, however many deletes it brings",
			"should-hold",
			pull(0, [run("seeder", "delete", 2_000)], true),
			"A device's first pull has nothing to protect yet (ADR 0002, decision 4).",
		],
	])
}
