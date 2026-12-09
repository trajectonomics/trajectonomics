import type { LogEntry } from "../../src/index"
import { ok, type Row } from "./author-check"
import { leave, setRole } from "./author-steps"

/** Entries that seal nothing need no epoch keys (ADR 0010, decision 5). */
export function rowsFour(team: LogEntry[]): Row[] {
	return [
		[
			"author: a writer leaves with no epoch keys",
			team,
			"bo",
			leave("bo"),
			ok(3, false, []),
			"A leave seals nothing, so it needs no epoch keys: a member can leave before its device has the newest envelope.",
			{ held: [] },
		],
		[
			"author: a promotion with no epoch keys",
			team,
			"ana",
			setRole("ana", "cy", "writer"),
			ok(3, false, []),
			"A set-role that takes nothing away seals nothing, so it needs no epoch keys.",
			{ held: [] },
		],
	]
}
