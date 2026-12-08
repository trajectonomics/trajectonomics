/**
 * The codes the sync modules raise (openretire ADR-0095), kept beside the modules that raise them so
 * the one registry table stays inside its file-size budget. The exit class follows ADR-0010: 1 for
 * a file or check this CLI could not trust, 2 for input the rules refuse, 3 for a refusal by a key
 * or by the relay.
 */
export const syncErrorCodes = {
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
} as const

/** Every code the sync modules raise. The store never raises them, so its contract test excludes them. */
export type SyncRaised = keyof typeof syncErrorCodes
