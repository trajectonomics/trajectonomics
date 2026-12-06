/** Address formatting and safe failure-code extraction for Cloudflare Email Service. */
import type { EmailAddress } from "@cloudflare/workers-types"

/** Parses `"Name <addr@host>"` into `{ name, email }`, unwraps a bare `<addr@host>`, or keeps it. */
export function emailAddressOf(value: string): string | EmailAddress {
	const match = /^\s*(.*?)\s*<([^<>\s]+@[^<>\s]+)>\s*$/.exec(value)
	if (match === null) return value.trim()
	const [, rawName, email] = match
	if (rawName === undefined || email === undefined) return value.trim()
	const name = rawName.replace(/^"(.*)"$/, "$1").trim()
	return name === "" ? email : { name, email }
}

/** Error code or name without ever logging the recipient's email address. */
export function logSendFailure(updateId: string, userId: string, error: unknown): void {
	let code = "unknown_error"
	if (typeof error === "object" && error !== null) {
		const record = error as { code?: unknown; name?: unknown }
		if (typeof record.code === "string" && record.code !== "") code = record.code
		else if (typeof record.name === "string" && record.name !== "") code = record.name
	}
	console.warn("marketing send failed", updateId, userId, code)
}
