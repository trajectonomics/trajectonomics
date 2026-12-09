import { membersErrorCodes } from "./error-codes-members"
import { sharingErrorCodes } from "./error-codes-share"

/**
 * The codes the sync modules raise (openretire ADR-0095), kept beside the modules that raise them so
 * the one registry table stays inside its file-size budget. The exit class follows ADR-0010: 1 for
 * a file or check this CLI could not trust, 2 for input the rules refuse, 3 for a refusal by a key
 * or by the relay.
 */
export const coreErrorCodes = {
	sync_keys_corrupt: {
		exit: 1,
		message: "The sync keys file, or the key bundle in it, is not one this CLI wrote.",
	},
	sync_password_weak: {
		exit: 2,
		message: "The sync password is too weak: it needs 12 characters and a strength score of 4.",
	},
	sync_password_wrong: {
		exit: 3,
		message: "The sync password does not open this account's keys.",
	},
	sync_recovery_wrong: {
		exit: 3,
		message: "The recovery key does not open this account's keys.",
	},
	sync_self_check_failed: {
		exit: 1,
		message: "A key or key bundle did not pass this CLI's own check, so it was not used.",
	},
	sync_bad_relay_url: {
		exit: 2,
		message: "The sync relay is not an origin this CLI accepts.",
	},
	sync_relay_unreachable: {
		exit: 3,
		message: "The sync relay could not be reached.",
	},
	sync_relay_refused: {
		exit: 3,
		message: "The sync relay refused the request.",
	},
	sync_not_set_up: {
		exit: 2,
		message: "Sync is not set up for this ledger.",
	},
	sync_already_set_up: {
		exit: 2,
		message: "Sync is already set up on this device.",
	},
	sync_already_set_up_elsewhere: {
		exit: 3,
		message: "This account already has a personal space that this device does not hold.",
	},
	sync_join_needs_empty_ledger: {
		exit: 2,
		message:
			"Joining needs an empty ledger: this one already holds rows beyond the personal entity.",
	},
	sync_space_untrusted: {
		exit: 3,
		message:
			"The relay offered a space this account did not create, so this device did not join it.",
	},
	sync_no_account: {
		exit: 3,
		message: "The sync relay has no account for this sign-in.",
	},
	sync_relay_restoring: {
		exit: 3,
		message: "The sync relay is restoring its keys, so it cannot join this device yet.",
	},
	sync_busy: {
		exit: 5,
		message: "The ledger changed while sync was reading the relay, so nothing was written.",
	},
	sync_push_conflict: {
		exit: 3,
		message: "Records still changed after three push rounds: the relay keeps refusing them.",
	},
	sync_copy_failed: {
		exit: 1,
		message: "The daily copy of the ledger could not be written, so nothing was written.",
	},
	sync_keys_missing: {
		exit: 1,
		message: "Sync is set up for this ledger, but its sync keys file is missing.",
	},
} as const

/** Every code the sync modules raise: the core registry above, the sharing codes and the membership codes. */
export const syncErrorCodes: typeof coreErrorCodes &
	typeof sharingErrorCodes &
	typeof membersErrorCodes = {
	...coreErrorCodes,
	...sharingErrorCodes,
	...membersErrorCodes,
}

/** Every code the sync modules raise. The store never raises them, so its contract test excludes them. */
export type SyncRaised = keyof typeof syncErrorCodes
