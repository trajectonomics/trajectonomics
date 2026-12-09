/**
 * The codes the membership leaves raise (cli ADR-0095 §10). They sit in their own file so the registry in
 * error-codes.ts stays inside its file-size budget. The exit class follows ADR-0010: 2 for input the rules
 * refuse, 3 for a refusal by a key or by the relay.
 */
export const membersErrorCodes = {
	sync_no_such_member: {
		exit: 2,
		message: "That account is not a member of the space.",
	},
	sync_personal_space: {
		exit: 2,
		message: "The personal space is this account's own: no one can be removed from it or leave it.",
	},
	sync_owner_cannot_leave: {
		exit: 2,
		message:
			"The owner cannot leave a space: ownership must pass to another member first, which this CLI cannot do yet.",
	},
	sync_keys_not_vouched: {
		exit: 3,
		message:
			"The owner has not vouched for that member's keys, so the member cannot become an admin.",
	},
	sync_not_a_summary_space: {
		exit: 2,
		message: "That space is a household space: only a summary space holds summaries.",
	},
	sync_resign_refused: {
		exit: 3,
		message:
			"The relay refused the re-sign. The change of membership stands; the next sync push tries the re-sign again.",
	},
} as const
