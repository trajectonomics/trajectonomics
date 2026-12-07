import type { Definition } from "./scenario-definition"
import { baseStart, headAt, logStep, pullOf } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/** The T2 rows: a relay that withholds or deletes data, and the T3 row of a shorter log it serves. */
export function relayScenarios(): Definition[] {
	const honest = builderFor("t3-log-rolled-back")
	return [
		{
			id: "t2-withheld-changes",
			threat: "T2",
			description:
				"The relay returns an empty page and then reports itself unavailable. The device keeps its own copy of every record, so the edit it made offline stays, and no record is lost.",
			start: baseStart(),
			steps: [
				{ client: "edit", type: "transaction", id: "t1", field: "memo", value: "offline note" },
				{ relay: "unavailable" },
				pullOf([], 4),
			],
			verdicts: [[{ verdict: "applied" }], [{ verdict: "warned", problem: "unavailable" }], []],
			keeps: ["t2"],
		},
		{
			id: "t2-deleted-without-notice",
			threat: "T2",
			description:
				"The relay claims the space was deleted, with no notice from its owner. The device warns and keeps every record, because only a deletion notice signed by the owner removes a space's records.",
			start: baseStart(),
			steps: [{ relay: "space-deleted" }],
			verdicts: [[{ verdict: "warned", problem: "space-deleted" }]],
			keeps: ["t1", "t2"],
		},
		{
			id: "t3-log-rolled-back",
			threat: "T3",
			description:
				"The relay serves a shorter membership log that does not hold the head the device saw. The device warns that the log forked and keeps its own, so a change from a writer in that log is still accepted.",
			start: baseStart(),
			steps: [logStep("ana"), pullOf([honest.honest(5, "bo", headAt("ana-bo", 1))])],
			verdicts: [[{ verdict: "warned", problem: "forked" }], [{ verdict: "applied", seq: 5 }]],
		},
	]
}
