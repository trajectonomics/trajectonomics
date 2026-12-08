import type { Database } from "bun:sqlite"
import { DAY_MS } from "./gates"
import { resetPlanCache } from "./plan-source"
import type { PolarProduct } from "./rules"
import type { BillingSettings } from "./settings"
import { fakeBillingDb } from "./test-d1"

/** The fixtures billing's unit tests share: a clock, the products, a D1 stand-in and the rows they read. */

export const NOW = Date.UTC(2026, 11, 8, 12)
export const PAID_FROM = NOW - 40 * DAY_MS
export const MAX_BYTES = 268_435_456
export const PRODUCTS: PolarProduct[] = [
	{ plan: "sync", interval: "month", productId: "p-sync" },
	{ plan: "family", interval: "month", productId: "p-family" },
]
export const SETTINGS: BillingSettings = {
	paidFrom: PAID_FROM,
	polarApi: "https://polar.test",
	products: PRODUCTS,
	checkoutSuccessUrl: undefined,
}
/** A Standard Webhooks secret: `whsec_` and the base64 of its key. */
export const SECRET = "whsec_MDEyMzQ1Njc4OWFiY2RlZg=="

/** A fresh D1 stand-in and a clean plan cache, for one test. */
export function freshDb() {
	resetPlanCache()
	return fakeBillingDb()
}

export function insertSub(
	sql: Database,
	id: string,
	holder: string,
	plan: string,
	status: string,
	modified = 1000,
) {
	sql
		.query(
			"INSERT INTO subscriptions (id, holder, plan, status, period_end, modified_at) VALUES (?, ?, ?, ?, NULL, ?)",
		)
		.run(id, holder, plan, status, modified)
}
export const insertSeat = (sql: Database, holder: string, accountId: string, addedAt: number) =>
	sql
		.query("INSERT INTO seats (holder, account_id, added_at) VALUES (?, ?, ?)")
		.run(holder, accountId, addedAt)
export const insertKnown = (sql: Database, accountId: string) =>
	sql.query("INSERT INTO known (account_id, at) VALUES (?, ?)").run(accountId, 1)
export const insertLapse = (sql: Database, accountId: string, lapsedAt: number) =>
	sql.query("INSERT INTO lapses (account_id, lapsed_at) VALUES (?, ?)").run(accountId, lapsedAt)
export const rows = (sql: Database, query: string) => sql.query(query).all()

/** Replaces `globalThis.fetch` with `handler`; the returned function restores it. */
export function stubFetch(
	handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
): () => void {
	const original = globalThis.fetch
	globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) =>
		Promise.resolve(handler(String(input), init))) as unknown as typeof fetch
	return () => {
		globalThis.fetch = original
	}
}

/** A Polar subscription object, as the webhook and the listing both carry it. */
export function subscriptionData(
	holder: string,
	productId: string,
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
