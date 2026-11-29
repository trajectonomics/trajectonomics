import { productPayload, productSinceDay } from "../core/product-payload"
import { readProductMetrics } from "../db/product"
import type { Env, RequestContext } from "../env"
import { PRODUCT_MAX_AGE, productCacheKey, productStaleCacheKey } from "./cache"
import { cachedFreshFor, cachedStale } from "./read-cache"
import { json, methodNotAllowed } from "./responses"

/**
 * Handles `GET /data/api/product`: four daily aggregates for the last 90 days, the newest value
 * with its fetch time, cached for 15 minutes like the other public reads. No id leaves the Worker.
 */
export async function handleProduct(
	request: Request,
	env: Env,
	context: RequestContext,
): Promise<Response> {
	if (request.method !== "GET") return methodNotAllowed("GET")
	const key = productCacheKey(request)
	const staleKey = productStaleCacheKey(request)
	const cached = context.cache === undefined ? undefined : await context.cache.match(key)
	if (cached !== undefined) return cached
	try {
		const today = new Date(context.nowMs).toISOString().slice(0, 10)
		const rows = await readProductMetrics(env.DB, productSinceDay(today))
		const body = productPayload(rows, today)
		return await cachedFreshFor(context.cache, key, staleKey, body, PRODUCT_MAX_AGE)
	} catch (error) {
		console.error("data: product read failed", error)
		return (
			(await cachedStale(context.cache, staleKey)) ??
			json({ error: "storage_error" }, { status: 503 })
		)
	}
}
