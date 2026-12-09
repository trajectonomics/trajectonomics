import { fixedHex } from "./helpers"
import type { Definition } from "./scenario-definition"
import { baseStart, headAt, pullOf } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/** The T2 row (ADR 0002, decision 11): a generation that is not 32 lowercase hex is refused, and changes nothing. */
export function generationScenarios(): Definition[] {
	const g1 = fixedHex("t2 generation malformed 1", 16)
	const g2 = fixedHex("t2 generation malformed 2", 16)
	const head = headAt("ana-bo", 1)
	const b = builderFor("t2-generation-malformed")
	return [
		{
			id: "t2-generation-malformed",
			threat: "T2",
			description:
				"The relay answers under a generation the device cannot read, so each malformed generation is refused as bad-generation and changes nothing (steps 1-6: an uppercase hex generation, a short one, one that is not hex at all, a 33-character one, one with a trailing newline, and an empty one). The first well-formed generation is recorded (step 0). An honest pull still applies under it (step 7), and naming that same generation again does nothing (step 8): if any malformed generation had been recorded instead, that step would restart the device from seq 0 and the end state's highestSeq would be 0, not 5.",
			start: baseStart(),
			steps: [
				{ relay: "generation", generation: g1 },
				{ relay: "generation", generation: g2.toUpperCase() },
				{ relay: "generation", generation: g2.slice(0, 31) },
				{ relay: "generation", generation: "g".repeat(32) },
				{ relay: "generation", generation: `${g2}0` },
				{ relay: "generation", generation: `${g2}\n` },
				{ relay: "generation", generation: "" },
				pullOf([b.honest(5, "bo", head)]),
				{ relay: "generation", generation: g1 },
			],
			verdicts: [
				[],
				[{ verdict: "refused", problem: "bad-generation" }],
				[{ verdict: "refused", problem: "bad-generation" }],
				[{ verdict: "refused", problem: "bad-generation" }],
				[{ verdict: "refused", problem: "bad-generation" }],
				[{ verdict: "refused", problem: "bad-generation" }],
				[{ verdict: "refused", problem: "bad-generation" }],
				[{ verdict: "applied", seq: 5 }],
				[],
			],
			keeps: ["t1", "t2"],
		},
	]
}
