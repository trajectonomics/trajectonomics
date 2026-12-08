import type { Definition } from "./scenario-definition"
import { baseStart, headAt, NOW_MS, pullOf, TXN, txnFields } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/** The T6 rows that alter a signed change: a forged author, a flipped byte, a moved blind id. */
export function changeScenarios(): Definition[] {
	const forged = builderFor("t6-forged-change")
	const altered = builderFor("t6-altered-ciphertext")
	const moved = builderFor("t6-moved-blind-id")
	const head = headAt("ana-bo", 1)
	return [
		{
			id: "t6-forged-change",
			threat: "T6",
			description:
				"The relay replays a genuine ciphertext of ana's and signs it with its own key, so it appears to be ana's. The device refuses it, because the signature does not verify under ana's key.",
			start: baseStart(),
			steps: [
				pullOf([
					forged.change({
						by: "ana",
						signer: "relay",
						seq: 5,
						head,
						id: "t1",
						fields: txnFields(1600, "rice", NOW_MS - 30_000, "ana"),
					}),
					forged.honest(6, "bo", head),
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
			id: "t6-altered-ciphertext",
			threat: "T6",
			description:
				"The relay flips one byte of a signed ciphertext before it serves it. The signature covers the ciphertext's hash, so the device refuses the change and accepts the honest one after it.",
			start: baseStart(),
			steps: [
				pullOf([altered.honest(5, "bo", head, { flipLast: true }), altered.honest(6, "ana", head)]),
			],
			verdicts: [
				[
					{ verdict: "refused", seq: 5, problem: "bad-signature" },
					{ verdict: "applied", seq: 6 },
				],
			],
		},
		{
			id: "t6-moved-blind-id",
			threat: "T6",
			description:
				"The relay replaces a signed change's blind id with another record's, so the change lands on the wrong record. The signature covers the blind id, so the device refuses the change.",
			start: baseStart(),
			steps: [
				pullOf([
					moved.change({
						by: "bo",
						seq: 5,
						head,
						id: "t1",
						fields: txnFields(1500, "rice", NOW_MS - 30_000, "bo"),
						wireBlind: { type: TXN, id: "t2" },
					}),
					moved.honest(6, "ana", head),
				]),
			],
			verdicts: [
				[
					{ verdict: "refused", seq: 5, problem: "bad-signature" },
					{ verdict: "applied", seq: 6 },
				],
			],
			keeps: ["t1", "t2"],
		},
	]
}
