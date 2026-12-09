import { clientHeaders, upstreamHeaders } from "./proxy-headers"

/** A request as the proxy received it, with its body's bytes. */
export type Sent = {
	readonly method: string
	readonly path: string
	readonly headers: Headers
	readonly body: Uint8Array
}

/** What the upstream answered: the status, the headers a phone may see, and the whole body. */
export type Reply = {
	readonly status: number
	readonly headers: Headers
	readonly body: Uint8Array
}

/** Sends one request upstream with its bytes as they came, and reads the whole reply. Throws when the upstream is down. */
export async function forward(upstream: string, sent: Sent): Promise<Reply> {
	const hasBody = sent.method !== "GET" && sent.method !== "HEAD"
	const response = await fetch(`${upstream}${sent.path}`, {
		method: sent.method,
		headers: upstreamHeaders(sent.headers),
		...(hasBody ? { body: sent.body } : {}),
		redirect: "manual",
	})
	return {
		status: response.status,
		headers: clientHeaders(response.headers),
		body: new Uint8Array(await response.arrayBuffer()),
	}
}
