import type { D1Database, R2Bucket, RateLimit, SendEmail } from "@cloudflare/workers-types"

/** Everything the Worker is given: D1, R2, the email binding and the two rate limiters. */
export type Env = {
	DB: D1Database
	IMAGES: R2Bucket
	NOTIFY?: SendEmail
	NOTIFY_FROM: string
	NOTIFY_TO?: string
	SUBMIT_LIMIT: RateLimit
	RECEIPT_LIMIT: RateLimit
}

/** The per-request inputs the Worker passes in, so `src/core/` stays free of clocks and crypto. */
export type RequestContext = {
	nowMs: number
	randomBytes: (length: number) => Uint8Array
	waitUntil: (promise: Promise<unknown>) => void
}
