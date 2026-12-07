import type { VectorCase } from "./helpers"
import { replayCase } from "./log-case"
import { casesOf } from "./ops"

/** The authority rules of ADR 0004 decisions 2 and 9: key changes, emergency members and transfers. */
export async function invalidKeyCases(): Promise<VectorCase[]> {
	return casesOf([
		replayCase(
			"invalid: the key-change takeover",
			"key-change-attack",
			"bo is an admin, so bo may not change the owner's keys: forbidden at 2. The forged remove at 3, signed with the evil key, is never reached.",
		),
		replayCase(
			"invalid: an admin changes another admin's keys",
			"admin-key-changes-admin",
			"Only the owner changes an admin's keys: forbidden at 3.",
		),
		replayCase(
			"invalid: an admin removes an emergency member",
			"remove-emergency-by-admin",
			"Only the owner removes an emergency member: forbidden at 3.",
		),
		replayCase(
			"invalid: an admin changes an emergency member's role",
			"set-role-emergency-by-admin",
			"set-role is owner-only for an emergency member: forbidden at 3.",
		),
		replayCase(
			"invalid: an admin makes a writer an admin",
			"set-role-admin-by-admin",
			"Granting admin is owner-only: forbidden at 3.",
		),
		replayCase(
			"invalid: ownership passed to an emergency member",
			"transfer-to-emergency",
			"A transfer targets an admin, writer or reader: bad-target at 3.",
		),
	])
}
