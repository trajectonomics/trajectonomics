import { entryHash, toHex } from "../../src/index"
import type { VectorFile } from "./helpers"
import { add, buildLog, genesis, remove } from "./log-builder"
import { casesOf } from "./ops"

const STEPS = [
	genesis("ana"),
	add("ana", "bo", "writer", "all", 1),
	add("ana", "cam", "writer", "all", 1),
	add("ana", "dee", "reader", "all", 1),
	add("ana", "eve", "reader", "all", 1),
	add("ana", "fay", "writer", "all", 1),
	add("ana", "gil", "writer", "all", 1),
	remove("ana", "cam", 2),
]

const UNSEEN_HEAD = "ab".repeat(32)

/** The change validity file: the removed-member attack, the unknown-head warning and the role checks. */
export async function validityFile(): Promise<VectorFile> {
	const entries = buildLog(STEPS)
	const heads = entries.map((entry) => toHex(entryHash(entry)))
	const base = { entries, knownHeads: heads }
	return {
		note: "checkChange (ADR 0004, decision 3): a change is valid only when its author holds owner, admin or writer at the device's current head and the signature verified under the author's current key, and a head the device has never seen is a warning. The heads are the entries' hashes, in order.",
		cases: await casesOf([
			[
				"removed member's change naming an older head",
				"validity-check",
				{ ...base, author: "acc-cam", logHead: heads[6], verified: true },
				"cam was removed by entry 7 (the last entry). cam's change names the head at entry 6, which the device has seen, so there is no warning. verified is true: cam's old signature does verify under the key it held before the removal, so the only thing that refuses the change is the role test at the current head. The result is valid false with no warnings.",
			],
			[
				"removed member's change at the current head",
				"validity-check",
				{ ...base, author: "acc-cam", logHead: heads[7], verified: true },
				"The same removed member, naming the current head. Naming the newest head does not help a removed member either: valid false, no warnings.",
			],
			[
				"writer's change at the current head",
				"validity-check",
				{ ...base, author: "acc-bo", logHead: heads[7], verified: true },
				"bo is a writer at the current head, its signature verifies, and the head is known. valid true with no warnings.",
			],
			[
				"writer's change under an unseen head",
				"validity-check",
				{ ...base, author: "acc-bo", logHead: UNSEEN_HEAD, verified: true },
				"bo is a writer and verifies, so the change is valid. The head it names was never seen by this device, which is a warning, not a refusal: valid true with warning unknown-head.",
			],
			[
				"reader's change",
				"validity-check",
				{ ...base, author: "acc-dee", logHead: heads[7], verified: true },
				"dee was added as a reader and holds no writing role, so the change is not valid even though it verifies. valid false.",
			],
			[
				"change that does not verify",
				"validity-check",
				{ ...base, author: "acc-bo", logHead: heads[7], verified: false },
				"bo holds a writing role, but the signature did not verify under bo's current key, so valid false with no warnings.",
			],
		]),
	}
}
