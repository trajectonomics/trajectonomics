/**
 * The codes the sharing leaves raise (openretire ADR-0010, decisions 2 to 7). They sit in their own file so the registry
 * in error-codes.ts stays inside its file-size budget. The exit class follows ADR-0010: 2 for input the rules refuse, 3
 * for a refusal by a key or by the relay.
 */
export const sharingErrorCodes = {
	sync_already_in_household: {
		exit: 2,
		message:
			"This ledger already syncs with a household: a ledger syncs with one household at a time.",
	},
	sync_bad_name: {
		exit: 2,
		message:
			"A name is 1 to 64 characters, with no leading or trailing space and no control or format character.",
	},
	sync_code_mismatch: {
		exit: 3,
		message: "The safety code does not match the one this device shows for that account.",
	},
	sync_entry_refused: {
		exit: 3,
		message: "The space's membership log refused the change, so nothing was written.",
	},
	sync_invite_expired: {
		exit: 2,
		message: "The invite has expired, so it can no longer be used.",
	},
	sync_join_unknown: {
		exit: 2,
		message: "This device has not asked to join that space.",
	},
	sync_link_invalid: {
		exit: 2,
		message: "The invite link is not one this CLI can read.",
	},
	sync_missing_epoch_key: {
		exit: 3,
		message:
			"This device is missing a key for part of the space's history, so it cannot read the space yet: pull again later.",
	},
	sync_no_such_space: {
		exit: 2,
		message: "This device holds no sync state for that space.",
	},
	sync_not_admitted: {
		exit: 3,
		message: "The space's inviter has not added this account yet, so there is nothing to accept.",
	},
	sync_not_allowed: {
		exit: 3,
		message: "This account's role in that space does not allow it.",
	},
	sync_relay_mismatch: {
		exit: 2,
		message: "The invite is for a different relay than this device syncs with.",
	},
	sync_request_invalid: {
		exit: 3,
		message: "The join request did not pass this device's checks, so it was cleared.",
	},
	sync_request_unknown: {
		exit: 2,
		message: "This device holds no join request with that id.",
	},
	sync_space_deleted: {
		exit: 3,
		message: "The owner deleted this space, so it no longer syncs.",
	},
	sync_space_unreadable: {
		exit: 3,
		message: "The space's name cannot be read by this account yet, so pull again later.",
	},
} as const
