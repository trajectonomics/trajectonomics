import type { VectorCase } from "./helpers"
import { replayCase } from "./log-case"
import { casesOf } from "./ops"

/** Who vouched for keys (ADR 0004, decision 2), and a re-added member who is no leaver. */
export async function vouchLogCases(): Promise<VectorCase[]> {
	return casesOf([
		replayCase(
			"invalid: a key change by an admin, then the owner's transfer to that member",
			"vouch-attack-transfer",
			"bo, an admin, set cam's keys at entry 3, so cam's keys are not vouched by the owner. The owner's transfer at 4 is forbidden.",
		),
		replayCase(
			"invalid: a key change by an admin, then the owner's promotion of that member",
			"vouch-attack-promote",
			"The same attack with a set-role to admin in place of the transfer: forbidden at 4.",
		),
		replayCase(
			"invalid: a key change by an admin, then the owner moves that member to emergency",
			"vouch-attack-emergency",
			"Only the owner can remove an emergency contact, so the move to emergency at 4, which starts epoch 2, needs keys the owner vouched for: forbidden.",
		),
		replayCase(
			"invalid: an admin adds a member, and the owner promotes them unconfirmed",
			"vouch-bo-adds-cam-promoted",
			"bo added cam at entry 2, so the owner did not vouch for cam. The promotion at 3 is forbidden.",
		),
		replayCase(
			"valid: the owner's confirming key change, then the same transfer",
			"vouch-confirmed-transfer",
			"The owner writes a key-change of cam to the keys bo set (entry 4), and the transfer at 5 is accepted. Owner acc-cam at n 5.",
		),
		replayCase(
			"valid: the owner's confirming key change, then the same promotion",
			"vouch-confirmed-promote",
			"After the confirming key-change at entry 4, the set-role to admin at 5 is accepted.",
		),
		replayCase(
			"valid: the owner's confirming key change, then the same move to emergency",
			"vouch-confirmed-emergency",
			"After the confirming key-change at entry 4, the set-role to emergency at 5, which starts epoch 2, is accepted.",
		),
		[
			"a member who left and is added again is no leaver",
			"log-trace",
			{ entries: { log: "rejoin" } },
			"bo leaves at entry 2 and is added with history all at 3, so rotationPending is empty from entry 3. The rotate at 4 re-signs for nobody.",
		],
	])
}
