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
				"The relay answers with a cursor that no honest relay sends, in two ways: an empty page with a cursor far ahead of the device's highest seq (2^40, step 1), and a page whose one change at seq 6 carries a cursor past that change's seq (step 2). Before this check, the empty jump was taken as the device's highest seq, so every later sync warned rolled-back until a new generation came. Now each page is refused as bad-cursor and the device changes nothing, no seq, no cursor, no booking, so the same change with its cursor at its own seq applies (step 3) and the device ends at seq 6. This is denial of service only: nothing is applied from a refused page or leaked.",
			start: baseStart(),
			steps: [
				pullOf([jumped.honest(5, "bo", head, { id: "t3" })]),
				pullOf([], 1_099_511_627_776),
				pullOf([jumped.honest(6, "bo", head, { id: "t4" })], 16),
				pullOf([jumped.honest(6, "bo", head, { id: "t4" })], 6),
			],
			verdicts: [
				[{ verdict: "applied", seq: 5 }],
				[{ verdict: "refused", problem: "bad-cursor" }],
				[{ verdict: "refused", problem: "bad-cursor" }],
				[{ verdict: "applied", seq: 6 }],
			],
			keeps: ["t1", "t2"],
		},
	]
}
