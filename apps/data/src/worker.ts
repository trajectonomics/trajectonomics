import { healthReport } from "./core/health"
import { upsertProductMetrics } from "./db/product"
import { readLastIngest } from "./db/read"
import type { Env } from "./env"
import type { CacheLike } from "./http/cache"
import { defaultJwksSource } from "./http/jwks"
import { handleRequest } from "./http/router"
import { fetchProductMetrics } from "./sources/product"

function cache(): CacheLike {
	return caches.default as unknown as CacheLike
}

export default {
	fetch(request: Request, env: Env): Promise<Response> {
		return handleRequest(request, env, {
			nowMs: Date.now(),
			cache: cache(),
			jwks: defaultJwksSource,
		})
	},
	async scheduled(_controller: { cron: string }, env: Env): Promise<void> {
		const nowMs = Date.now()
		const lastIngestAt = await readLastIngest(env.DB)
		const health = healthReport(lastIngestAt, nowMs)
		if (health.stale) {
			console.warn(`data: no ingest for ${health.minutesSinceIngest ?? "unknown"} minutes`)
		}
		try {
			const rows = await fetchProductMetrics(env, fetch, nowMs)
			const fetchedAtIso = new Date(nowMs).toISOString()
			await upsertProductMetrics(env.DB, fetchedAtIso.slice(0, 10), fetchedAtIso, rows)
		} catch {
			// A failed hour keeps each metric's last good row; it never breaks the health tick.
			console.warn("data: product metrics tick failed")
		}
	},
}
