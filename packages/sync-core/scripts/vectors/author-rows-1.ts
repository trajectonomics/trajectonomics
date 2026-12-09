import type { LogEntry } from "../../src/index"
import { ALL, ok, type Row, to } from "./author-check"
import { add, remove, rotate, setRole } from "./author-steps"

export function rowsOne(team: LogEntry[]): Row[] {
	return [
		[
			"author: the owner removes a writer",
			team,
			"ana",
			remove("ana", "bo"),
			ok(4, true, to(["acc-ana", "acc-ben", "acc-cy", "acc-dee", "acc-ed"], 4)),
			"A removal starts epoch 4, sealed to the members who stay.",
		],
		[
			"author: an admin removes a writer",
			team,
			"ben",
			remove("ben", "dee"),
			ok(4, true, to(["acc-ana", "acc-ben", "acc-bo", "acc-cy", "acc-ed"], 4)),
			"An admin removes a writer and starts an epoch.",
		],
		[
			"author: an admin cannot remove an admin",
			team,
			"ben",
			remove("ben", "ben"),
			{ problem: "forbidden" },
			"Only the owner removes an admin.",
		],
		[
			"author: a writer cannot remove",
			team,
			"bo",
			remove("bo", "cy"),
			{ problem: "forbidden" },
			"A writer has no administration right.",
		],
		[
			"author: the owner demotes a writer",
			team,
			"ana",
			setRole("ana", "ed", "reader"),
			ok(4, true, to(ALL, 4)),
			"writer to reader takes writing away, so it starts epoch 4 for all six.",
		],
		[
			"author: a promotion needs no epoch",
			team,
			"ana",
			setRole("ana", "cy", "writer"),
			ok(3, false, []),
			"reader to writer takes nothing away, so no epoch and no envelopes.",
		],
		[
			"author: the owner rotates",
			team,
			"ana",
			rotate("ana"),
			ok(4, true, to(ALL, 4)),
			"A rotation starts epoch 4 for every member.",
		],
		[
			"author: the owner adds a member from now",
			team,
			"ana",
			add("ana", "fay", "writer", "from-now"),
			ok(4, true, to([...ALL, "acc-fay"], 4)),
			"from-now starts epoch 4, so the newcomer is sealed the new epoch.",
		],
	]
}
