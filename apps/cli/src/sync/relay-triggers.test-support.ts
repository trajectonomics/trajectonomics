import { type RelayClient, relayClient } from "./relay/client"

/** A relay client whose every request is answered with one status, through the real client and transport. */
export function refusingRelay(status: number): RelayClient {
	const answer = async () => new Response(JSON.stringify({ error: "unauthorized" }), { status })
	return relayClient({ origin: "http://127.0.0.1:1", fetcher: answer as unknown as typeof fetch })
}

/** An origin nothing listens on: its port was free a moment ago, and no relay has taken it since. */
export async function closedOrigin(): Promise<string> {
	const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("") })
	const origin = `http://127.0.0.1:${server.port}`
	await server.stop(true)
	return origin
}
