import { isRecord, type RunResult } from "./phone-run"
import { PhoneError, type SyncStatus } from "./phone-types"

/**
 * The error a failed command throws. Exit 2 is a usage error and keeps its stderr; exit 1 carries the
 * reply's fixed code; any other exit keeps its stderr too.
 */
export function failureOf(command: string, result: RunResult): PhoneError {
	if (result.exit === 2) {
		return new PhoneError("usage", `sync-phone ${command} was refused: ${result.stderr.trim()}`)
	}
	const code = replyCode(result.reply)
	if (result.exit === 1 && code !== undefined) {
		return new PhoneError(code, `sync-phone ${command} failed: ${code}`)
	}
	return new PhoneError(
		`exit-${result.exit}`,
		`sync-phone ${command} exited ${result.exit}: ${result.stderr.trim()}`,
	)
}

/** A text field of a reply. A reply without one is a contract break, so it throws. */
export function textOf(reply: Record<string, unknown>, key: string): string {
	const value = reply[key]
	if (typeof value !== "string") throw new TypeError(`sync-phone replied without a text "${key}"`)
	return value
}

/** The `status` of a reply, checked to carry a state. */
export function statusOf(reply: Record<string, unknown>): SyncStatus {
	const status = reply["status"]
	if (!isRecord(status) || typeof status["state"] !== "string") {
		throw new TypeError("sync-phone replied without a status")
	}
	return status as SyncStatus
}

function replyCode(reply: Record<string, unknown> | undefined): string | undefined {
	const error = reply?.["error"]
	return typeof error === "string" ? error : undefined
}
