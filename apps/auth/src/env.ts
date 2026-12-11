import type { D1Database, Fetcher, SendEmail } from "@cloudflare/workers-types"

/** The assets binding as the Worker calls it: one request in, one response out. */
export interface Assets {
	fetch(request: Request): Promise<Response>
}

/**
 * The bindings and vars `wrangler.jsonc` gives the auth Worker. The four OAuth secrets and the
 * Better Auth secret are Worker secrets, never `vars`. `DATA` is optional: a local Worker or a
 * self-hosted deployment without the data service still deletes the account and queues the call.
 */
export type Env = {
	DB: D1Database
	/** The built person pages, which the Worker runs first for so a page can follow the Language rule. */
	ASSETS: Assets
	DATA?: Fetcher
	/**
	 * The sync relay, which the Account page's Sync panel reads through (ADR 0008 §7). Optional: without
	 * it the panel reports sync unavailable, and nothing else changes.
	 */
	RELAY?: Fetcher
	/**
	 * The hosted MCP server, which the Account page's MCP panel issues tokens through (ADR 0013).
	 * Optional: without it the panel reports MCP unavailable, and nothing else changes.
	 */
	MCP?: Fetcher
	/** The shared secret the platform presents to the MCP server's admin endpoint. A Worker secret. */
	MCP_ADMIN_SECRET?: string
	BETTER_AUTH_SECRET: string
	BETTER_AUTH_URL: string
	/**
	 * Comma-separated issuers the account API still accepts from before the host move. Optional: an
	 * empty or missing value accepts only `BETTER_AUTH_URL` (ADR 0006).
	 */
	AUTH_LEGACY_ISSUERS?: string
	ENVIRONMENT?: string
	DEV_ONLY?: string
	GOOGLE_CLIENT_ID?: string
	GOOGLE_CLIENT_SECRET?: string
	GITHUB_CLIENT_ID?: string
	GITHUB_CLIENT_SECRET?: string
	/** The Thai LINE Login channel. Both halves absent means the provider is not offered. */
	LINE_TH_CLIENT_ID?: string
	LINE_TH_CLIENT_SECRET?: string
	PASSKEY_RP_ID?: string
	PASSKEY_ORIGIN?: string
	/** Cloudflare Email Service. Optional: local work and tests run without credentials (ADR 0009). */
	EMAIL?: SendEmail
	/** The bearer token `POST /api/marketing/send` requires. A Worker secret, never `vars`. */
	MARKETING_SEND_SECRET?: string
	/** The HMAC key for the one-click unsubscribe token, so a link needs no session. */
	MARKETING_UNSUBSCRIBE_SECRET?: string
	/** The visible From line, defaulting to the dedicated updates subdomain. */
	MARKETING_FROM_ADDRESS?: string
	/** Optional From line for transactional emergency emails once a dedicated domain is onboarded. */
	EMERGENCY_FROM_ADDRESS?: string
	/** The Reply-To line, defaulting to the human address every product update carries. */
	MARKETING_REPLY_TO?: string
	/** The physical postal address every product-update email must show. */
	MARKETING_POSTAL_ADDRESS?: string
}
