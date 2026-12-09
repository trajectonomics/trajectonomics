import { entryHash, toHex } from "../../src/index"
import type { VectorFile } from "./helpers"
import { CAUSE } from "./log-defs-chains"
import { casesOf } from "./ops"

const UNSEEN_HEAD = "ab".repeat(32)
const headAt = (n: number): string =>
	toHex(entryHash(CAUSE[n] as NonNullable<(typeof CAUSE)[number]>))

/** The change validity file: the removed-member attack, the unknown-head warning and the role checks, on the cause log. */
export async function validityFile(): Promise<VectorFile> {
	const base = { entries: { log: "cause-14" } }
	return {
		note: "checkChange (ADR 0004, decision 3): a change is valid only when its author holds owner, admin or writer at the device's current head and the signature verified under the author's current key, and a head the device has never seen is a warning. The device has seen every head of the log: the entries' hashes.",
		cases: await casesOf([
			[
				"removed member's change naming an older head",
				"validity-check",
				{ ...base, author: "acc-cam", logHead: headAt(6), verified: true },
				"cam's signature verifies under its old key, and the head is known, so only the role test at the current head refuses it. valid false, no warnings.",
			],
			[
				"removed member's change at the current head",
				"validity-check",
				{ ...base, author: "acc-cam", logHead: headAt(13), verified: true },
				"Naming the newest head does not help. valid false, no warnings.",
			],
			[
				"writer's change at the current head",
				"validity-check",
				{ ...base, author: "acc-dee", logHead: headAt(13), verified: true },
				"dee writes at the head and verifies. valid true, no warnings.",
			],
			[
				"writer's change under an unseen head",
				"validity-check",
				{ ...base, author: "acc-dee", logHead: UNSEEN_HEAD, verified: true },
				"dee writes and verifies, and the unseen head is a warning, not a refusal. valid true, warning unknown-head.",
			],
			[
				"a log head that is not 32 bytes is refused, not a warning",
				"validity-check",
				{ ...base, author: "acc-dee", logHead: headAt(13).slice(0, 62), verified: true },
				"A head of 31 bytes cannot be a log head (ADR 0004), so checkChange refuses it: invalid-input.",
			],
			[
				"reader's change",
				"validity-check",
				{ ...base, author: "acc-bo", logHead: headAt(13), verified: true },
				"bo is a reader at the head, so a verified change is still refused. valid false.",
			],
			[
				"change that does not verify",
				"validity-check",
				{ ...base, author: "acc-dee", logHead: headAt(13), verified: false },
				"dee writes, but the signature does not verify. valid false, no warnings.",
			],
			[
				"an author with a lone surrogate is refused, not a failed check",
				"validity-check",
				{ ...base, author: "acc-\ud800", logHead: headAt(13), verified: true },
				"The log replays, then the author decodes as text: a lone surrogate is invalid-input, so the check never runs and the answer is an error, not valid false.",
			],
		]),
	}
}
