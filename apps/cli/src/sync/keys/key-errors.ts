import { type AppError, fail } from "../../errors"

/** The sync password does not open this account's keys. */
export function wrongPassword(): AppError {
	return fail("sync_password_wrong", {
		hint: "Type the sync password again. If it is lost, the recovery key opens the account.",
	})
}

/** The recovery key does not open this account's keys, or is not a recovery key at all. */
export function wrongRecovery(): AppError {
	return fail("sync_recovery_wrong", {
		hint: "Check each group of the recovery key, which is written in 14 groups of four characters.",
	})
}

/** A key bundle this device cannot use: a wrap that cannot be read, or a bundle that does not verify. */
export function keysCorrupt(reason: string): AppError {
	return fail("sync_keys_corrupt", {
		message: `The key bundle cannot be used: ${reason}.`,
		hint: "Do not retry with the same bundle. Sync from a device that holds the newest keys.",
	})
}

/** A key this CLI made or checked did not open as it should, so it was not used. */
export function selfCheckFailed(): AppError {
	return fail("sync_self_check_failed", {
		hint: "Nothing was sent. Run the command again; if it fails again, report it.",
	})
}
