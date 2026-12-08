/**
 * A fake Polar on a loopback port, for the wrangler integration test: its subscription listing (which a test can make
 * list nothing or fail), and its checkout, which records what it was sent.
 */

export type FakePolar = {
	readonly port: number
	/** The checkout bodies Polar was sent, in order. */
	readonly checkouts: unknown[]
	/** What the listing answers with: its items, or a `500` when `fail` is set. */
	readonly listing: { items: unknown[]; fail: boolean }
	stop(): void
}

export function startFakePolar(): FakePolar {
	const checkouts: unknown[] = []
	const listing = { items: [] as unknown[], fail: false }
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		async fetch(request) {
			const url = new URL(request.url)
			if (request.method === "GET" && url.pathname === "/v1/subscriptions/") {
				if (listing.fail) return new Response("down", { status: 500 })
				const total = listing.items.length
				return Response.json({
					items: listing.items,
					pagination: { total_count: total, max_page: 1 },
				})
			}
			if (request.method === "POST" && url.pathname === "/v1/checkouts/") {
				checkouts.push(await request.json())
				return Response.json({ url: "https://checkout.test/c/1" })
			}
			return new Response("not found", { status: 404 })
		},
	})
	return { port: server.port ?? 0, checkouts, listing, stop: () => void server.stop(true) }
}

/** A Polar subscription object, as the webhook and the listing both carry it. */
export function subscriptionFixture(
	productId: string,
	holder: string,
	status: string,
	modified: number,
) {
	return {
		id: `sub_${holder}`,
		status,
		product_id: productId,
		current_period_end: null,
		modified_at: new Date(modified).toISOString(),
		created_at: new Date(1000).toISOString(),
		customer: { external_id: holder },
	}
}
