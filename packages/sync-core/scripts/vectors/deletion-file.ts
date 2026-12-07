import { toHex } from "../../src/index"
import { deletionCheckCases } from "./deletion-cases-check"
import { deletionCheckMoreCases } from "./deletion-cases-check-more"
import { deletionWireCases } from "./deletion-cases-wire"
import { headOf } from "./deletion-steps"
import { FIX } from "./fixtures"
import { fixedHex, type Inputs, type VectorFile } from "./helpers"
import { seedOf } from "./log-people"
import { casesOf } from "./ops"

const signing = (
	name: string,
	keyName: string,
	log: string,
	index: number,
	note: string,
): [string, string, Inputs, string] => [
	name,
	"deletion-sign",
	{ spaceId: FIX.spaceId, logHead: headOf(log, index), seed: toHex(seedOf(keyName)) },
	note,
]

/** The owner's deletion notice over the space's log head (ADR 0004, decision 10): the signed bytes, the check, and the DELETE body. */
export async function deletionFile(): Promise<VectorFile> {
	const signs = await casesOf([
		signing(
			"deletion signed by the owner at the last entry",
			"dee",
			"valid",
			9,
			"dee owns the space after the transfer at entry 9. The signed bytes are the space delete label, the space id, then the log head.",
		),
		signing(
			"deletion signed over an earlier head",
			"ana2",
			"valid",
			8,
			"The message names entry 8's head, so its signature differs from the one over entry 9.",
		),
		[
			"deletion with a log head of 31 bytes",
			"deletion-sign",
			{ spaceId: FIX.spaceId, logHead: fixedHex("short head", 31), seed: toHex(seedOf("dee")) },
			"A log head must be 32 bytes: invalid-input.",
		],
		[
			"deletion with a space id of 15 bytes",
			"deletion-sign",
			{
				spaceId: fixedHex("short space", 15),
				logHead: headOf("valid", 9),
				seed: toHex(seedOf("dee")),
			},
			"A space id must be 16 bytes: invalid-input.",
		],
	])

	return {
		note: "The owner's signed space deletion notice (ADR 0004, decision 10). The signed bytes are the space delete label, the space id, then the log head (ADR 0003's label table). A notice is {space_id, log_head, signature} in lowercase hex. deletion-check refuses a notice unless the log replays, the notice names its last entry, and the owner the log leaves there signed it. deletion-wire is the DELETE body validator.",
		cases: [
			...signs,
			...(await deletionCheckCases()),
			...(await deletionCheckMoreCases()),
			...(await deletionWireCases()),
		],
	}
}
