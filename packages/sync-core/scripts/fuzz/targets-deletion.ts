import { refusedWhen, type Target } from "./target"
import { entryLeaves, entryOptional } from "./targets-shared"

const deletionWire: Target = {
	name: "deletion-wire",
	op: "deletion-wire",
	spec: {
		json: ["body"],
		retype: ["body"],
		leaves: {
			"body.notice.space_id": "hex16",
			"body.notice.log_head": "hex32",
			"body.notice.signature": "hex64",
		},
	},
	candidates: (v) =>
		v.cases("deletion.json", "deletion-wire").map((c) => ({ name: c.name, input: c.inputs })),
	refused: refusedWhen("ok", false),
	neverThrows: true,
}

const deletionCheck: Target = {
	name: "deletion-check",
	op: "deletion-check",
	spec: {
		json: ["notice", "entries"],
		retype: ["notice", "entries"],
		leaves: {
			"notice.space_id": "hex16",
			"notice.log_head": "hex32",
			"notice.signature": "hex64",
			...entryLeaves("entries[*]"),
		},
		bound: ["notice.space_id", "notice.log_head", "notice.signature", "entries"],
		optional: entryOptional("entries[*]"),
		truncatable: ["entries"],
		trusted: ["spaceId", "remembered"],
	},
	candidates: (v) =>
		v.cases("deletion.json", "deletion-check").map((c) => ({ name: c.name, input: c.inputs })),
	refused: refusedWhen("ok", false),
	neverThrows: true,
	costly: true,
}

export const DELETION_TARGETS: Target[] = [deletionWire, deletionCheck]
