import { type AppError, fail } from "../../errors"
import type { RelayFailure } from "./transport"

/** A relay's refusal word is printed only when it is a plain code, as the intake client prints its own (ADR-0094). */
const RELAY_WORD = /^[a-z0-9-]{1,40}$/

/**
 * A relay failure as the typed error a command raises: `sync_relay_unreachable`, or `sync_relay_refused`
 * with the status and the relay's own word. The relay checks a request before it writes anything, so a
 * refusal leaves the relay with nothing stored from it.
 */
export function relayError(failure: RelayFailure): AppError {
	if (failure.code === "sync_relay_unreachable") {
		return fail("sync_relay_unreachable", {
			hint: "Check the network and the relay's origin, then run the command again.",
		})
	}
	const word = failure.error !== null && RELAY_WORD.test(failure.error) ? failure.error : undefined
	const reason = word === undefined ? `HTTP ${failure.status}` : `${word} (HTTP ${failure.status})`
	return fail("sync_relay_refused", {
		message: `The sync relay refused the request: ${reason}.`,
		hint: "The relay stored nothing from this request. Run the command again once the relay's answer is resolved.",
		details: { status: failure.status, error: word ?? null },
	})
}
