import type { LogEntry } from "../../src/index"
import { invalidLogMoreCases } from "./cases-log-invalid-more"
import { invalidShapeCases } from "./cases-log-shape"
import type { VectorCase } from "./helpers"
import { add, buildLog, genesis, leave, remove, type Step } from "./log-builder"
import { casesOf } from "./ops"

const FF_HASH = "ff".repeat(32)

const base = (steps: Step[]): LogEntry[] => buildLog(steps)

export async function invalidLogCases(): Promise<VectorCase[]> {
	const genAna = genesis("ana")
	const bo = add("ana", "bo", "writer", "all", 1)
	const main = await casesOf([
		[
			"invalid: a broken chain",
			"log-replay",
			{ entries: base([genAna, { ...bo, prevHash: FF_HASH }]) },
			"Entry 1 is signed correctly, but its prev_hash names no entry: the head before it is genesis. The chain check runs before the signature check, so the problem is bad-prev-hash at n 1.",
		],
		[
			"invalid: a skipped n",
			"log-replay",
			{ entries: base([genAna, bo, { ...add("ana", "cam", "reader", "all", 1), n: 3 }]) },
			"Entry 2 claims n 3 where 2 follows 1, and its prev_hash is correct. The n check fails first, bad-n at 3.",
		],
		[
			"invalid: a wrong signer",
			"log-replay",
			{ entries: base([genAna, { ...bo, signer: "cam" }]) },
			"The owner's add of bo is signed with cam's key, not the owner's current key. The signature check fails: bad-signature at 1.",
		],
		[
			"invalid: a writer adds a member",
			"log-replay",
			{ entries: base([genAna, bo, add("bo", "cam", "reader", "all", 1)]) },
			"Writers may not add members (ADR 0004 decision 1). bo's add of cam is signed correctly, so forbidden at 2.",
		],
		[
			"invalid: a wrong epoch",
			"log-replay",
			{ entries: base([genAna, bo, remove("ana", "bo", 1)]) },
			"A remove takes a right away, so it must start epoch 2. This one stays at 1, so bad-epoch at 2.",
		],
		[
			"invalid: a missing key_commit",
			"log-replay",
			{
				entries: base([genAna, bo, { ...remove("ana", "bo", 2), commit: false, envelopes: true }]),
			},
			"The remove starts epoch 2 but carries no key_commit, so the epoch has no commitment a recipient could check: bad-key-commit at 2.",
		],
		[
			"invalid: an admin removes an admin",
			"log-replay",
			{
				entries: base([
					genAna,
					add("ana", "al", "admin", "all", 1),
					add("ana", "bea", "admin", "all", 1),
					remove("al", "bea", 2),
				]),
			},
			"Only the owner may remove an admin (ADR 0004 decision 1), so al's remove of bea is forbidden at 3.",
		],
		[
			"invalid: the owner leaves",
			"log-replay",
			{ entries: base([genAna, bo, leave("ana", 1)]) },
			"The owner may not leave; the owner must transfer first (ADR 0004 decision 2). forbidden at 2.",
		],
		[
			"invalid: a non-owner adds an emergency member",
			"log-replay",
			{
				entries: base([
					genAna,
					add("ana", "al", "admin", "all", 1),
					add("al", "eve", "emergency", "all", 1),
				]),
			},
			"Only the owner adds an admin or an emergency member (ADR 0004 decision 2). al is an admin, so forbidden at 2.",
		],
	])
	return [...main, ...(await invalidLogMoreCases()), ...(await invalidShapeCases())]
}
