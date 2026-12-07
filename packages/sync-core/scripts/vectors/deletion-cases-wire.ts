import { noticeOf, without } from "./deletion-steps"
import type { Inputs, VectorCase } from "./helpers"
import { casesOf } from "./ops"

/** The DELETE body validator (ADR 0002, decision 5): the body is {notice}, each field lowercase hex of its length. */
export async function deletionWireCases(): Promise<VectorCase[]> {
	const owner = await noticeOf("dee", "valid", 9)
	const wire = { notice: owner }

	const wires: Array<[string, Inputs, string]> = [
		["deletion body with the owner's notice", { body: wire }, "The body is {notice}. ok."],
		["deletion body that is not an object", { body: null }, "not-an-object at deletion."],
		["deletion body with no notice", { body: {} }, "missing-field at deletion."],
		[
			"deletion body with an extra field",
			{ body: { ...wire, extra: 1 } },
			"unknown-field at deletion.",
		],
		["deletion notice that is a string", { body: { notice: "x" } }, "not-an-object at notice."],
		[
			"deletion notice missing its signature",
			{ body: { notice: without(owner, "signature") } },
			"missing-field at notice.",
		],
		[
			"deletion notice with an extra field",
			{ body: { notice: { ...owner, extra: 1 } } },
			"unknown-field at notice.",
		],
		[
			"deletion space id that is not a string",
			{ body: { notice: { ...owner, space_id: 5 } } },
			"bad-field at space_id.",
		],
		[
			"deletion log head of the wrong length",
			{ body: { notice: { ...owner, log_head: String(owner["log_head"]).slice(2) } } },
			"bad-length at log_head.",
		],
		[
			"deletion signature with uppercase hex",
			{ body: { notice: { ...owner, signature: String(owner["signature"]).toUpperCase() } } },
			"bad-encoding at signature: the length is right, but the hex is not lowercase.",
		],
	]

	return casesOf(
		wires.map(([name, inputs, note]): [string, string, Inputs, string] => [
			name,
			"deletion-wire",
			inputs,
			note,
		]),
	)
}
