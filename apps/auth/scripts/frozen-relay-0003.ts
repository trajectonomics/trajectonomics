import type { OAuthResourceDefinition } from "../src/core/resources"

/**
 * The relay resource as `0003_oauth_clients.sql` inserted it. `0009_relay_audience.sql` renamed the
 * identifier to `RELAY_AUDIENCE` (#1407), so `0003` keeps this value and cannot read the manifest.
 */
export const RELAY_IDENTIFIER_0003 = "https://relay.trajectonomics.com"

export const RELAY_RESOURCE_0003: OAuthResourceDefinition = Object.freeze({
	identifier: RELAY_IDENTIFIER_0003,
	name: "Trajectonomics relay",
	accessTokenTtl: 900,
	allowedScopes: ["openid", "profile", "email", "offline_access"] as const,
})
