import { type AppError, fail } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import type { RelayReply } from "../relay/transport"

/** A refusal by the relay's own rules: the relay stored nothing from the request (ADR-0095 §1). */
export function refusedByRelay(message: string): AppError {
	return fail("sync_relay_refused", {
		message,
		hint: "The relay stored nothing from this request. Run the command again once the relay's answer is resolved.",
	})
}

/** Another process holds the ledger's write lock, so the run wrote nothing. */
export function busyFailure(): AppError {
	return fail("database_busy", {
		details: { retryable: true },
		hint: `Another ${PROGRAM_NAME} process is writing; retry the command.`,
	})
}

/** Whether a reply is the relay's refusal with this status and error word. */
export function isRelayRefusal<T>(reply: RelayReply<T>, status: number, error: string): boolean {
	return (
		!reply.ok &&
		reply.code === "sync_relay_refused" &&
		reply.status === status &&
		reply.error === error
	)
}

/** The `stale` blind ids a push's 409 names, or undefined when the reply is not that refusal. */
export function staleOf<T>(reply: RelayReply<T>): readonly string[] | undefined {
	if (reply.ok || reply.code !== "sync_relay_refused") return undefined
	if (reply.status !== 409 || reply.error !== "stale") return undefined
	const stale = (reply.detail as { readonly stale?: unknown } | null)?.stale
	return Array.isArray(stale) && stale.every((id) => typeof id === "string") ? stale : undefined
}

/** Whether a relay reply is a refusal with this status, whatever its `error` word (relay ADR 0001). */
export function isStatus<T>(reply: RelayReply<T>, status: number): boolean {
	return !reply.ok && reply.code === "sync_relay_refused" && reply.status === status
}
