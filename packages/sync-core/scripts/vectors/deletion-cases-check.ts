import { checkInputs, headOf, noticeOf, OTHER_SPACE, without } from "./deletion-steps"
import { flipLastByte, type Inputs, type VectorCase } from "./helpers"
import { casesOf } from "./ops"

/** The deletion check (ADR 0004, decision 10): the owner's notice holds, and each way it can fail is refused. */
export async function deletionCheckCases(): Promise<VectorCase[]> {
	const owner = await noticeOf("dee", "valid", 9)
	const ownerAtFive = await noticeOf("ana", "valid-5", 4)
	const oldOwner = await noticeOf("ana2", "valid", 9)
	const stale = await noticeOf("ana2", "valid", 8)
	const admin = await noticeOf("al", "cause-14", 13)
	const otherSpace = await noticeOf("dee", "valid", 9, OTHER_SPACE)
	const flipped = { ...owner, signature: flipLastByte(String(owner["signature"])) }

	const checks: Array<[string, Inputs, string]> = [
		[
			"deletion check: the owner's notice at the last entry",
			checkInputs(owner, "valid"),
			"After the transfer, dee signs over entry 9's head, and dee is the owner there. ok.",
		],
		[
			"deletion check: the owner's notice at the last entry of a log they still hold",
			checkInputs(ownerAtFive, "valid-5"),
			"Ana owns the space through entry 4, and her notice names that head. ok.",
		],
		[
			"deletion check: the remembered head is held",
			checkInputs(owner, "valid", { remembered: { n: 9, head: headOf("valid", 9) } }),
			"Entry 9 is still there with the remembered head, so the notice stands. ok.",
		],
		[
			"deletion check: a notice over an earlier head",
			checkInputs(stale, "valid"),
			"The notice names entry 8's head, not the last entry's: stale-head. The signature is not read.",
		],
		[
			"deletion check: the old owner at the new head after the transfer",
			checkInputs(oldOwner, "valid"),
			"Ana signed over entry 9 with her own key, but dee is the owner there: bad-signature.",
		],
		[
			"deletion check: a non-owner admin signs at the head",
			checkInputs(admin, "cause-14"),
			"Al is an admin at entry 13, and ana still owns the space there: bad-signature.",
		],
		[
			"deletion check: a notice for another space",
			checkInputs(otherSpace, "valid"),
			"The notice's space id is not the space checked: wrong-space.",
		],
		[
			"deletion check: a flipped signature byte",
			checkInputs(flipped, "valid"),
			"One bit of the signature changed: bad-signature.",
		],
		[
			"deletion check: a remembered head the log does not hold",
			checkInputs(ownerAtFive, "valid-5", { remembered: { n: 9, head: headOf("valid", 9) } }),
			"The device saw entry 9, and this log stops at entry 4: log-invalid, forked at 9. The notice is never read.",
		],
		[
			"deletion check: a notice missing its signature",
			checkInputs(without(owner, "signature"), "valid"),
			"A notice has exactly its three fields: bad-notice.",
		],
		[
			"deletion check: a notice with an extra field",
			checkInputs({ ...owner, extra: "x" }, "valid"),
			"An unknown field makes it bad-notice.",
		],
		[
			"deletion check: a notice with an uppercase space id",
			checkInputs({ ...owner, space_id: String(owner["space_id"]).toUpperCase() }, "valid"),
			"Hex must be lowercase: bad-notice, before the space is compared.",
		],
		[
			"deletion check: a notice with a short log head",
			checkInputs({ ...owner, log_head: String(owner["log_head"]).slice(2) }, "valid"),
			"A log head is 64 hex characters: bad-notice.",
		],
		["deletion check: no notice", checkInputs(null, "valid"), "Null is not a notice: bad-notice."],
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
