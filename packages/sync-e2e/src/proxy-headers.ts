/** Headers that belong to one connection, so a proxy never forwards them. */
const HOP_BY_HOP = [
	"connection",
	"keep-alive",
	"proxy-authenticate",
	"proxy-authorization",
	"te",
	"trailer",
	"transfer-encoding",
	"upgrade",
]

/** The request headers sent upstream. `host` and `content-length` go too: fetch sets them itself. */
export function upstreamHeaders(from: Headers): Headers {
	return copyExcept(from, [...HOP_BY_HOP, "host", "content-length"])
}

/**
 * The reply headers sent to the phone. Fetch has already decoded the body, so the framing headers
 * that described the encoded bytes go too. `Sync-Generation` passes through.
 */
export function clientHeaders(from: Headers): Headers {
	return copyExcept(from, [...HOP_BY_HOP, "content-length", "content-encoding"])
}

function copyExcept(from: Headers, names: readonly string[]): Headers {
	const out = new Headers()
	for (const [name, value] of from) {
		if (!names.includes(name.toLowerCase())) out.append(name, value)
	}
	return out
}
