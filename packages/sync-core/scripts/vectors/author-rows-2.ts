import type { LogEntry } from "../../src/index"
import { ok, type Row } from "./author-check"
import { add, leave } from "./author-steps"

export function rowsTwo(team: LogEntry[]): Row[] {
	return [
		[
			"author: the owner adds a member with all history",
			team,
			"ana",
			add("ana", "fay", "writer", "all"),
			ok(3, false, [
				["acc-fay", 1],
				["acc-fay", 2],
				["acc-fay", 3],
			]),
			"history all seals epochs 1, 2 and 3 to the newcomer, and starts none.",
		],
		[
			"author: an admin adds a reader with all history",
			team,
			"ben",
			add("ben", "fay", "reader", "all"),
			ok(3, false, [
				["acc-fay", 1],
				["acc-fay", 2],
				["acc-fay", 3],
			]),
			"An admin may add a reader.",
		],
		[
			"author: an admin cannot add an admin",
			team,
			"ben",
			add("ben", "fay", "admin", "all"),
			{ problem: "forbidden" },
			"Only the owner grants admin.",
		],
		[
			"author: a writer cannot add a member",
			team,
			"bo",
			add("bo", "fay", "reader", "all"),
			{ problem: "forbidden" },
			"A writer adds nobody.",
		],
		[
			"author: a writer leaves",
			team,
			"bo",
			leave("bo"),
			ok(3, false, []),
			"A leave starts no epoch and carries no envelopes.",
		],
		[
			"author: the owner cannot leave",
			team,
			"ana",
			leave("ana"),
			{ problem: "forbidden" },
			"The owner transfers before it leaves.",
		],
	]
}
