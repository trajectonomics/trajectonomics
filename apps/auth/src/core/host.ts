/**
 * The legacy-host rule: a host the platform used to live on keeps answering the endpoints shipped
 * clients call, and sends every person-facing path to the canonical origin with the query kept
 * (ADR 0006).
 *
 * Pure: a URL, a method and the rule's facts in, an answer out.
 */

import { isAuthEndpointPath } from "./route"

/** What the rule needs: the hosts that are legacy, and the origin that replaced them. */
export interface LegacyHostRule {
	readonly legacyHosts: readonly string[]
	readonly canonicalOrigin: string
}

/** A legacy host's answer: where the request goes, and the status that keeps its method's meaning. */
export interface LegacyHostRedirect {
	readonly location: string
	readonly status: 301 | 308
}

/**
 * A host name without its port or a trailing root dot, lowercased, so neither a port, a fully
 * qualified `auth.trajectonomics.com.` nor a case difference decides.
 */
function normalizeHost(host: string): string {
	return host.replace(/:\d+$/, "").replace(/\.$/, "").toLowerCase()
}

/**
 * The redirect a legacy host answers with, or null when the request serves normally: a host that is
 * not legacy, or an endpoint path on a legacy host, which every method reaches as it is.
 *
 * A redirect keeps the pathname and the raw query byte for byte, because a signed OAuth query or a
 * device `user_code` must survive. A GET or HEAD is a permanent move (301); any other method is a
 * 308, which tells the client to repeat the same method and body at the new address.
 */
export function legacyHostRedirect(
	url: URL,
	method: string,
	rule: LegacyHostRule,
): LegacyHostRedirect | null {
	const host = normalizeHost(url.hostname)
	if (!rule.legacyHosts.some((legacy) => normalizeHost(legacy) === host)) return null
	if (isAuthEndpointPath(url.pathname)) return null
	return {
		location: `${rule.canonicalOrigin.replace(/\/+$/, "")}${url.pathname}${url.search}`,
		status: method === "GET" || method === "HEAD" ? 301 : 308,
	}
}
