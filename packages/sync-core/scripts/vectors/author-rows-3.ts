import type { LogEntry } from "../../src/index"
import { ok, type Row, to } from "./author-check"
import { add, remove, rotate, transfer } from "./author-steps"
import { keysBody } from "./log-people"

export function rowsThree(team: LogEntry[], teamLeft: LogEntry[]): Row[] {
	return [
		[
			"author: the owner transfers to a vouched admin",
			team,
			"ana",
			transfer("ana", "ben"),
			ok(3, false, []),
			"The transfer names an admin the owner vouched for.",
		],
		[
			"author: the rotation after a leave",
			teamLeft,
			"ben",
			rotate("ben"),
			ok(4, true, to(["acc-ana", "acc-ben", "acc-cy", "acc-dee", "acc-ed"], 4)),
			"The leaver gets no envelope for epoch 4.",
		],
		[
			"author: key-change is refused",
			team,
			"ana",
			{ by: "ana", kind: "key-change", body: keysBody("cy") },
			{ problem: "forbidden" },
			"key-change waits for identity-key rotation (ADR 0010, decision 9) and draws nothing.",
		],
		[
			"author: genesis is refused",
			team,
			"ana",
			{ by: "ana", kind: "genesis", body: keysBody("ana") },
			{ problem: "genesis-misplaced" },
			"A log has one genesis.",
		],
		[
			"author: an unknown author",
			team,
			"zed",
			remove("zed", "bo"),
			{ problem: "unknown-author" },
			"Only members write.",
		],
		[
			"author: a remove with no account",
			team,
			"ana",
			{ by: "ana", kind: "remove", body: {} },
			{ problem: "bad-body" },
			"The body is checked first.",
		],
		[
			"author: a removal of a stranger",
			team,
			"ana",
			remove("ana", "nobody"),
			{ problem: "bad-target" },
			"The target must be a member.",
		],
		[
			"author: an admin lacks the epoch 2 keys",
			team,
			"ben",
			add("ben", "fay", "writer", "all"),
			{ problem: "missing-epoch-key" },
			"history all needs every epoch's keys.",
			{ held: [1, 3] },
		],
		[
			"author: the owner lacks the current epoch's keys",
			team,
			"ana",
			rotate("ana"),
			{ problem: "missing-epoch-key" },
			"A rotation needs the current epoch's index key.",
			{ held: [1, 2] },
		],
		[
			"author: the signature is not the author's key",
			team,
			"ana",
			remove("ana", "bo"),
			{ problem: "bad-signature" },
			"The entry is signed with another member's seed, so the one-entry check refuses it after the draws.",
			{ signer: "ben" },
		],
	]
}
