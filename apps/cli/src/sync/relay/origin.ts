import type { Env } from "../../command"
import { type AppError, fail } from "../../errors"

/** The relay a sync command talks to when neither `--relay` nor `TRAJ_SYNC_URL` names another one. */
export const DEFAULT_RELAY_ORIGIN: string = "https://sync.trajectonomics.com"

/** The loopback hosts a local relay answers on: plain http, with an explicit port (openretire ADR-0095 §1). */
const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(["127.0.0.1", "localhost", "[::1]"])

/**
 * The relay origin a text names, or `sync_bad_relay_url`. An origin is `https`, or `http` on a loopback
 * host with an explicit port, the same rule `TRAJ_INTAKE_URL` follows (ADR-0094). A path other than `/`,
 * a query, a fragment, user info or whitespace is refused. The text is never echoed in the failure: a
 * URL typed with a credential in it must not reach a terminal or a log.
 */
export function parseRelayOrigin(text: string): string | AppError {
	if (!acceptableShape(text)) return invalidOrigin()
	let url: URL
	try {
		url = new URL(text)
	} catch {
		return invalidOrigin()
	}
	if (url.username !== "" || url.password !== "") return invalidOrigin()
	if (url.search !== "" || url.hash !== "" || url.pathname !== "/") return invalidOrigin()
	return isAcceptedScheme(url) ? url.origin : invalidOrigin()
}

/** The relay an invocation names: `--relay` wins, then `TRAJ_SYNC_URL`, then the hosted relay. */
export function relayOriginFrom(input: {
	readonly flag: string | undefined
	readonly env: Env
}): string | AppError {
	if (input.flag !== undefined) return parseRelayOrigin(input.flag)
	const fromEnvironment = input.env["TRAJ_SYNC_URL"]
	if (fromEnvironment !== undefined) return parseRelayOrigin(fromEnvironment)
	return DEFAULT_RELAY_ORIGIN
}

/** Refuses text that has whitespace, or a `?` or `#` anywhere, before the URL parser can strip either. */
function acceptableShape(text: string): boolean {
	return text.length > 0 && !/\s/.test(text) && !text.includes("?") && !text.includes("#")
}

/** `https` with a host, or `http` on a loopback host with a port. */
function isAcceptedScheme(url: URL): boolean {
	if (url.protocol === "https:") return url.hostname !== ""
	if (url.protocol !== "http:") return false
	return LOOPBACK_HOSTS.has(url.hostname) && url.port !== ""
}

function invalidOrigin(): AppError {
	return fail("sync_bad_relay_url", {
		message:
			"The sync relay must be an https origin, or an http origin on 127.0.0.1, localhost or [::1] with a port.",
		hint: "Give the origin alone, such as https://sync.example.com or http://127.0.0.1:8787, with no path, query, fragment or user info.",
	})
}
