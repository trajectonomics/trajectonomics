import type { LogEntry } from "../../src/index"
import { ok, type Row, to } from "./author-check"
import { keysBody } from "./log-people"

/** The key-change rows (ADR 0012, decision 5): the epochs each target is re-sealed, and who may write one. */
export function rowsFive(team: LogEntry[]): Row[] {
	return [
		[
			"author: key-change re-seals a from-now member only from its own epoch",
			team,
			"ana",
			{ by: "ana", kind: "key-change", body: keysBody("cy") },
			ok(3, false, [...to(["acc-cy"], 2), ...to(["acc-cy"], 3)]),
			"cy was added from epoch 2, so the key-change gives it epochs 2 and 3 and no earlier one (ADR 0012, decision 5).",
		],
		[
			"author: key-change re-seals an all-history member from epoch 1",
			team,
			"ana",
			{ by: "ana", kind: "key-change", body: keysBody("bo") },
			ok(3, false, [...to(["acc-bo"], 1), ...to(["acc-bo"], 2), ...to(["acc-bo"], 3)]),
			"bo was added with history all, so the key-change gives it every epoch from 1.",
		],
		[
			"author: the owner's own key-change seals every epoch to the new key",
			team,
			"ana",
			{ by: "ana", kind: "key-change", body: keysBody("ana") },
			ok(3, false, [...to(["acc-ana"], 1), ...to(["acc-ana"], 2), ...to(["acc-ana"], 3)]),
			"The owner re-seals its own epochs to its new X25519 key.",
		],
		[
			"author: a writer may not key-change another member",
			team,
			"ed",
			{ by: "ed", kind: "key-change", body: keysBody("bo") },
			{ problem: "forbidden" },
			"Only the owner, or an admin for a writer or reader, changes another member's keys.",
		],
	]
}
