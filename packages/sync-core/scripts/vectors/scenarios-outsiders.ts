import type { Definition } from "./scenario-definition"
import { baseStart, epochKeys, headAt, pullOf } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/** The T13, T14 and T17 rows: a stolen key after a rekey, a removed member's push, and a reader's key that writes. */
export function outsiderScenarios(): Definition[] {
	const rekey = builderFor("t13-old-key-after-rekey")
	const pushes = builderFor("t14-removed-member-pushes")
	const reader = builderFor("t17-reader-key-writes")
	const removedHead = headAt("scenario-bo-removed", 2)
	return [
		{
			id: "t13-old-key-after-rekey",
			threat: "T13",
			description:
				"Someone who stole a member's old identity key signs changes with it after the member was rekeyed. The device checks the signature against the member's current key, so the stolen key is refused.",
			start: baseStart({ log: { log: "scenario-bo-rekeyed" } }),
			steps: [
				pullOf([
					rekey.honest(5, "bo", headAt("scenario-bo-rekeyed", 2), { signer: "bo" }),
					rekey.honest(6, "bo", headAt("scenario-bo-rekeyed", 2), { signer: "bo2" }),
				]),
			],
			verdicts: [
				[
					{ verdict: "refused", seq: 5, problem: "bad-signature" },
					{ verdict: "applied", seq: 6 },
				],
			],
		},
		{
			id: "t14-removed-member-pushes",
			threat: "T14",
			description:
				"A member removed in a new epoch pushes a change at the old one, citing the current head. The device refuses it, because the member no longer writes in the log.",
			start: baseStart({ log: { log: "scenario-bo-removed" }, keys: [epochKeys(1), epochKeys(2)] }),
			steps: [
				pullOf([
					pushes.honest(5, "bo", removedHead, { epoch: 1 }),
					pushes.honest(6, "ana", removedHead, { epoch: 2 }),
				]),
			],
			verdicts: [
				[
					{ verdict: "refused", seq: 5, problem: "not-a-writer" },
					{ verdict: "applied", seq: 6 },
				],
			],
		},
		{
			id: "t17-reader-key-writes",
			threat: "T17",
			description:
				"A hosted MCP server holding a reader key signs a change to the space. The device refuses it, because a reader has no writing role in the log.",
			start: baseStart({ log: { log: "scenario-mcp-reader" } }),
			steps: [
				pullOf([
					reader.honest(5, "mcp", headAt("scenario-mcp-reader", 1)),
					reader.honest(6, "ana", headAt("scenario-mcp-reader", 1)),
				]),
			],
			verdicts: [
				[
					{ verdict: "refused", seq: 5, problem: "not-a-writer" },
					{ verdict: "applied", seq: 6 },
				],
			],
		},
	]
}
