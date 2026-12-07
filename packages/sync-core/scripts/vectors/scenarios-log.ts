import type { Definition } from "./scenario-definition"
import { baseStart, headAt, logStep, NOW_MS, pullOf, txnFields } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

const coffee = (by: string) => txnFields(700, "coffee", NOW_MS - 30_000, by)

/** The T4 rows that add a member without an authority: an unsigned add, and the relay adding itself. */
export function logScenarios(): Definition[] {
	const adds = builderFor("t4-member-added-unsigned")
	const self = builderFor("t4-relay-adds-itself")
	return [
		{
			id: "t4-member-added-unsigned",
			threat: "T4",
			description:
				"The relay offers a membership entry that adds a member, signed with the relay's key rather than an admin's. The device refuses it, and refuses a change from that member, because the member is not in its log.",
			start: baseStart(),
			steps: [
				logStep("scenario-add-unsigned"),
				pullOf([
					adds.change({
						by: "mal",
						seq: 5,
						head: headAt("ana-bo", 1),
						id: "t3",
						fields: coffee("mal"),
					}),
					adds.honest(6, "bo", headAt("ana-bo", 1)),
				]),
			],
			verdicts: [
				[{ verdict: "refused", problem: "bad-signature" }],
				[
					{ verdict: "refused", seq: 5, problem: "not-a-writer" },
					{ verdict: "applied", seq: 6 },
				],
			],
		},
		{
			id: "t4-relay-adds-itself",
			threat: "T4",
			description:
				"The relay tries to add its own account to the space and then to write as it. The device refuses the entry because its author is not a member, and refuses the relay's change for the same reason.",
			start: baseStart({ log: { log: "ana" } }),
			steps: [
				logStep("unknown-author"),
				pullOf([
					self.change({
						by: "relay",
						seq: 5,
						head: headAt("ana", 0),
						id: "t3",
						fields: coffee("relay"),
					}),
					self.honest(6, "ana", headAt("ana", 0)),
				]),
			],
			verdicts: [
				[{ verdict: "refused", problem: "unknown-author" }],
				[
					{ verdict: "refused", seq: 5, problem: "not-a-writer" },
					{ verdict: "applied", seq: 6 },
				],
			],
		},
	]
}
