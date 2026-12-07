import { checkInputs, headOf, noticeOf, OTHER_SPACE, prefixOf } from "./deletion-steps"
import { FIX } from "./fixtures"
import type { Inputs, VectorCase } from "./helpers"
import { casesOf } from "./ops"

/** More deletion checks: the owner's key change, an earlier remembered head, a removed signer, and the order of the checks. */
export async function deletionCheckMoreCases(): Promise<VectorCase[]> {
	const owner = await noticeOf("dee", "valid", 9)
	const otherSpace = await noticeOf("dee", "valid", 9, OTHER_SPACE)
	const newKey = await noticeOf("ana2", "valid", 8)
	const oldKey = await noticeOf("ana", "valid", 8)
	const removed = await noticeOf("cam", "valid", 9)
	const afterKeyChange = (notice: unknown): Inputs => ({
		entries: prefixOf("valid", 9),
		spaceId: FIX.spaceId,
		notice,
	})

	const checks: Array<[string, Inputs, string]> = [
		[
			"deletion check: the owner's new key after a key change",
			afterKeyChange(newKey),
			"Entries 0 to 8: ana changed her key to ana2 at entry 8 and still owns the space. ok.",
		],
		[
			"deletion check: the owner's replaced key after a key change",
			afterKeyChange(oldKey),
			"Same log, signed with ana's replaced key: bad-signature. Only the owner's current key deletes.",
		],
		[
			"deletion check: a remembered head before the last entry",
			checkInputs(owner, "valid", { remembered: { n: 5, head: headOf("valid", 5) } }),
			"The device last saw entry 5, and the log goes on to entry 9: the notice at 9 stands. ok.",
		],
		[
			"deletion check: a removed member signs at the head",
			checkInputs(removed, "valid"),
			"Cam was removed at entry 4: bad-signature.",
		],
		[
			"deletion check: a malformed signature",
			checkInputs({ ...owner, signature: String(owner["signature"]).slice(2) }, "valid"),
			"A signature is 128 hex characters: bad-notice, not bad-signature.",
		],
		[
			"deletion check: another space's notice over a log that does not replay",
			checkInputs(otherSpace, "transfer-to-emergency"),
			"The space is compared before the log is replayed: wrong-space.",
		],
		[
			"deletion check: a forked log and a head that does not match",
			checkInputs(owner, "valid-5", { remembered: { n: 9, head: headOf("valid", 9) } }),
			"The log is checked before the head: log-invalid, forked at 9, not stale-head.",
		],
	]

	return casesOf(
		checks.map(([name, inputs, note]): [string, string, Inputs, string] => [
			name,
			"deletion-check",
			inputs,
			note,
		]),
	)
}
