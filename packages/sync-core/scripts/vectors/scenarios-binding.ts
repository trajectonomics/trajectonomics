import type { Definition } from "./scenario-definition"
import {
	baseStart,
	headAt,
	NOW_MS,
	OTHER_SPACE_ID,
	pullOf,
	TXN,
	txnFields,
} from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/** The T6 and T11 rows that bind a change to the wrong place or the wrong author: another space, another record, a token. */
export function bindingScenarios(): Definition[] {
	const space = builderFor("t6-moved-space")
	const sealed = builderFor("t6-sealed-for-another-blind-id")
	const token = builderFor("t11-token-without-keys")
	const head = headAt("ana-bo", 1)
	return [
		{
			id: "t6-moved-space",
			threat: "T6",
			description:
				"The relay takes a change written for another space and serves it in this one. The signature covers the space id, so the device refuses it.",
			start: baseStart(),
			steps: [
				pullOf([
					space.honest(5, "bo", head, { spaceId: OTHER_SPACE_ID }),
					space.honest(6, "ana", head),
				]),
			],
			verdicts: [
				[
					{ verdict: "refused", seq: 5, problem: "bad-signature" },
					{ verdict: "applied", seq: 6 },
				],
			],
		},
		{
			id: "t6-sealed-for-another-blind-id",
			threat: "T6",
			description:
				"A writer seals an edit of one record under another record's blind id, and signs that id, so the signature verifies. The record's ciphertext is bound to its own blind id, so the device's decryption refuses it.",
			start: baseStart(),
			steps: [
				pullOf([
					sealed.change({
						by: "bo",
						seq: 5,
						head,
						id: "t1",
						fields: txnFields(1500, "rice", NOW_MS - 30_000, "bo"),
						signBlind: { type: TXN, id: "t2" },
					}),
					sealed.honest(6, "ana", head),
				]),
			],
			verdicts: [
				[
					{ verdict: "refused", seq: 5, problem: "authentication-failed" },
					{ verdict: "applied", seq: 6 },
				],
			],
			keeps: ["t1", "t2"],
		},
		{
			id: "t11-token-without-keys",
			threat: "T11",
			description:
				"An attacker holding a platform token signs a change as a member, with a genuine ciphertext it has copied. The device refuses it, because the signature is not the member's.",
			start: baseStart(),
			steps: [
				pullOf([
					token.change({
						by: "bo",
						signer: "platform-attacker",
						seq: 5,
						head,
						id: "t1",
						fields: txnFields(1500, "rice", NOW_MS - 30_000, "bo"),
					}),
					token.honest(6, "bo", head),
				]),
			],
			verdicts: [
				[
					{ verdict: "refused", seq: 5, problem: "bad-signature" },
					{ verdict: "applied", seq: 6 },
				],
			],
		},
	]
}
