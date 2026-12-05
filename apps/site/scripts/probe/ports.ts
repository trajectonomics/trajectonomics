/**
 * `count` free loopback ports, held all at once so no two can be the same, and released together
 * only after every one is read. `wrangler dev` binds them after this returns.
 */
export async function freePorts(count: number): Promise<readonly number[]> {
	const servers = Array.from({ length: count }, () =>
		Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("") }),
	)
	try {
		const bound = servers
			.map((server) => server.port)
			.filter((port): port is number => port !== undefined)
		if (bound.length !== count) throw new Error("Bun.serve did not report every port it bound")
		if (new Set(bound).size !== bound.length) {
			throw new Error("Bun.serve bound the same port twice")
		}
		return bound
	} finally {
		await Promise.all(servers.map((server) => server.stop(true)))
	}
}

/** A free loopback port, taken and released before wrangler binds it. */
export async function freePort(): Promise<number> {
	const [port] = await freePorts(1)
	if (port === undefined) throw new Error("freePorts(1) returned no port")
	return port
}
