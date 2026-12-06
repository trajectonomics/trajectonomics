import type { D1Database } from "@cloudflare/workers-types"
import type { CacheLike } from "./http/cache"
import type { JwksSource } from "./http/jwks"

/** The bindings wrangler.jsonc gives the data Worker. */
export type Env = {
	DB: D1Database
	AUTH_ISSUER: string
	/**
	 * Comma-separated issuers tokens may still carry from before the host move. Optional: an empty or
	 * missing value accepts only `AUTH_ISSUER` (auth ADR 0006).
	 */
	AUTH_LEGACY_ISSUERS?: string
	/** The owner's auth user id, which binds the org row once (ADR 0015). */
	ORG_AUTH_USER_ID?: string
	/** Optional product-source secrets: a missing one skips its metric, never the tick. */
	POSTHOG_PERSONAL_API_KEY?: string
	POLAR_ACCESS_TOKEN?: string
	PLAY_SA_KEY?: string
	PLAY_REPORTS_BUCKET?: string
	/** Comma-separated owner install ids to leave out of the weekly people query. */
	OWNER_TELEMETRY_IDS?: string
	/** Optional GitHub token; the stars read works without it. */
	GITHUB_TOKEN?: string
}

/** Per-request dependencies the Worker injects and tests replace. */
export type RequestContext = {
	nowMs: number
	cache?: CacheLike
	jwks?: JwksSource
	/** Random bytes for the OAuth state, PKCE verifier and session id; tests inject a fixed one. */
	random?: (length: number) => Uint8Array
	/** The fetch the token exchange uses; tests inject a fake auth endpoint. */
	authFetch?: typeof fetch
}
