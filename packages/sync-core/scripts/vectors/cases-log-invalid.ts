import { invalidLogMoreCases } from "./cases-log-invalid-more"
import { invalidKeyCases } from "./cases-log-keys"
import { invalidShapeCases } from "./cases-log-shape"
import type { VectorCase } from "./helpers"
import { replayCase } from "./log-case"
import { casesOf } from "./ops"

/** The invalid logs, each named by the rule it breaks: chain, numbers, signatures, roles and epochs. */
export async function invalidLogCases(): Promise<VectorCase[]> {
	const main = await casesOf([
		replayCase(
			"invalid: a broken chain",
			"bad-prev-hash",
			"Entry 1's prev_hash names no entry, and the chain check runs first: bad-prev-hash at 1. Entry 1 is patched, not re-signed.",
		),
		replayCase("invalid: a skipped n", "skipped-n", "Entry 2 claims n 3, so bad-n at 3."),
		replayCase(
			"invalid: a wrong signer",
			"wrong-signer",
			"bo's add is signed with cam's key: bad-signature at 1.",
		),
		replayCase(
			"invalid: a writer adds a member",
			"writer-adds",
			"Writers may not add members (ADR 0004 decision 1): forbidden at 2.",
		),
		replayCase(
			"invalid: a wrong epoch",
			"wrong-epoch",
			"A remove takes a right away, so it starts epoch 2, not 1: bad-epoch at 2.",
		),
		replayCase(
			"invalid: a missing key_commit",
			"missing-key-commit",
			"The remove starts epoch 2 with no key_commit: bad-key-commit at 2.",
		),
		replayCase(
			"invalid: an admin removes an admin",
			"admin-removes-admin",
			"Only the owner removes an admin (ADR 0004 decision 2): forbidden at 3.",
		),
		replayCase(
			"invalid: the owner leaves",
			"owner-leaves",
			"The owner must transfer before leaving: forbidden at 2.",
		),
	])
	return [
		...main,
		...(await invalidLogMoreCases()),
		...(await invalidKeyCases()),
		...(await invalidShapeCases()),
	]
}
