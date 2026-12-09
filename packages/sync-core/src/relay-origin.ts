const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"])

/**
 * A relay origin as it is written: `https` or `http`, a lowercase DNS name or a bracketed IPv6
 * literal, and an optional port of up to five digits. Nothing else may follow the port, so there is
 * no path, query, fragment, user info, white space or trailing slash.
 */
const ORIGIN =
	/^(https|http):\/\/((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*|\[[0-9a-f:]+\])(?::([1-9][0-9]{0,4}))?$/

/**
 * True when text is exactly the origin of a relay (ADR 0010, decision 2): `https` on any host with no
 * default port `:443`, or `http` to `127.0.0.1`, `localhost` or `[::1]` with an explicit port other
 * than `:80`. Anything else, including a host in capitals, is false.
 */
export function isRelayOrigin(text: unknown): boolean {
	if (typeof text !== "string") return false
	const match = ORIGIN.exec(text)
	if (match === null) return false
	const [, scheme, host, port] = match
	if (port !== undefined && Number(port) > 65535) return false
	if (scheme === "https") return port !== "443"
	return LOOPBACK_HOSTS.has(host ?? "") && port !== undefined && port !== "80"
}
