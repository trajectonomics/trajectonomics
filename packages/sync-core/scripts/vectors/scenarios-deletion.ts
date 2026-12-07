import { signDeletionNotice } from "../../src/deletion"
import { fromHex } from "../../src/index"
import { seedOf } from "./log-people"
import type { Definition } from "./scenario-definition"
import { baseStart, headAt, SPACE_ID } from "./scenario-helpers"

/** The T2 row: a relay that says the space was deleted, with notices from a writer or over an older head. */
export function deletionScenarios(): Definition[] {
	const notice = (head: string, signer: string) =>
		signDeletionNotice({
			spaceId: fromHex(SPACE_ID),
			logHead: fromHex(head),
			ed25519Seed: seedOf(signer),
		})
	return [
		{
			id: "t2-deletion-notice-not-from-owner",
			threat: "T2",
			description:
				"The relay says the space was deleted and shows a notice signed by a writer over the current log head, then one the owner signed over an older log head. A device removes a space's records only on a notice its owner signed over the current log head (ADR 0004, decision 10).",
			start: baseStart(),
			steps: [
				{ relay: "deletion", notice: notice(headAt("ana-bo", 1), "bo") },
				{ relay: "deletion", notice: notice(headAt("ana-bo", 0), "ana") },
			],
			verdicts: [
				[{ verdict: "refused", problem: "bad-signature" }],
				[{ verdict: "refused", problem: "stale-head" }],
			],
			keeps: ["t1", "t2"],
		},
		{
			id: "t2-deletion-notice-from-owner",
			threat: "T2",
			description:
				"The owner signs a deletion notice over the current log head. The device removes the space's records.",
			start: baseStart(),
			steps: [{ relay: "deletion", notice: notice(headAt("ana-bo", 1), "ana") }],
			verdicts: [[{ verdict: "applied" }]],
			clears: true,
		},
	]
}
