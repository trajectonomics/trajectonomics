import { fixed } from "./helpers"
import { sealedFor } from "./scenario-bundles"
import type { Definition } from "./scenario-definition"
import { baseStart, headAt, keysOf, pullOf } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/** The T5 row: the relay seals keys the log did not commit. Sealing is async, so it is built apart. */
export async function envelopeScenarios(): Promise<Definition[]> {
	const honest = builderFor("t5-envelope-key-not-committed")
	return [
		{
			id: "t5-envelope-key-not-committed",
			threat: "T5",
			description:
				"The relay seals keys it made itself to the account, for an epoch whose commitment the log has signed, after the epoch's real keys. The device refuses them, because the keys do not match the commitment, and keeps the real keys it already holds, so a change from a writer still applies.",
			start: baseStart({ keys: [] }),
			steps: [
				{ relay: "envelope", epoch: 1, envelope: await sealedFor(1, "t5 honest", keysOf(1)) },
				{
					relay: "envelope",
					epoch: 1,
					envelope: await sealedFor(1, "t5 fake", {
						spaceKey: fixed("scenario relay space key", 32),
						indexKey: fixed("scenario relay index key", 32),
					}),
				},
				pullOf([honest.honest(5, "bo", headAt("ana-bo", 1))]),
			],
			verdicts: [
				[{ verdict: "applied" }],
				[{ verdict: "refused", problem: "commitment-mismatch" }],
				[{ verdict: "applied", seq: 5 }],
			],
		},
	]
}
