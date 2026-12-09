import type { Definition } from "./scenario-definition"
import { baseStart, headAt, pullOf } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/** The T3 row and the T2 row that serve a page the device must not take: a rolled-back page, and a cursor jumped ahead. */
export function pageScenarios(): Definition[] {
	const head = headAt("ana-bo", 1)
	const buffer = builderFor("t3-rolled-back-page-keeps-buffer")
	const jumped = builderFor("t2-cursor-jumped-ahead")
	return [
		{
			id: "t3-rolled-back-page-keeps-buffer",
			threat: "T3",
			description:
				"The relay serves pages that roll the device back in two ways: a cursor behind the highest seq the device has seen (step 1), and a first change at or below it (step 2). Each gets a warning and changes nothing, so the open sync still holds the change of step 0. The page that moves forward settles both changes (step 3).",
			start: baseStart(),
			steps: [
				{
					relay: "pull",
					response: { changes: [buffer.honest(5, "bo", head)], cursor: 5, more: true },
				},
				{ relay: "pull", response: { changes: [], cursor: 4, more: true } },
				{
					relay: "pull",
					response: { changes: [buffer.honest(5, "bo", head)], cursor: 6, more: true },
				},
				pullOf([buffer.honest(6, "bo", head, { id: "t4" })]),
			],
			verdicts: [
				[],
				[{ verdict: "warned", problem: "rolled-back" }],
				[{ verdict: "warned", problem: "rolled-back" }],
				[
					{ verdict: "applied", seq: 5 },
					{ verdict: "applied", seq: 6 },
				],
			],
			keeps: ["t1", "t2"],
		},
		{
			id: "t2-cursor-jumped-ahead",
			threat: "T2",
			description:
				"The relay answers with a cursor far ahead of any seq it has sent (2^40). The device cannot tell a jumped cursor from a rolled-back one, so it takes the jump as its highest seq and then warns on every later page with a lower cursor (steps 2 and 3). The warning is how the attack shows, and the device keeps its records and changes nothing else. A new storage generation is the way back, because it restarts the device's seqs. This is denial of service only: nothing is applied or leaked.",
			start: baseStart(),
			steps: [
				pullOf([jumped.honest(5, "bo", head, { id: "t3" })]),
				pullOf([], 1_099_511_627_776),
				pullOf([jumped.honest(6, "bo", head, { id: "t4" })], 6),
				pullOf([jumped.honest(7, "bo", head, { id: "t5" })], 7),
			],
			verdicts: [
				[{ verdict: "applied", seq: 5 }],
				[],
				[{ verdict: "warned", problem: "rolled-back" }],
				[{ verdict: "warned", problem: "rolled-back" }],
			],
			keeps: ["t1", "t2"],
		},
	]
}
