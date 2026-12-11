import { OAUTH_CLIENTS, type OAuthClientDefinition } from "../src/core/clients"
import {
	ACCOUNT_AUDIENCE,
	DATA_AUDIENCE,
	OAUTH_RESOURCES,
	type OAuthResourceDefinition,
} from "../src/core/resources"
import { RELAY_RESOURCE_0003 } from "./frozen-relay-0003"

/** Deterministic seed time for `0003`, so the generated SQL is stable history. */
export const SEEDED_AT = "2026-11-27T00:00:00.000Z"
/** The seed time of the later migration; the OpenJot client was added on 2026-12-03. */
export const OPENJOT_SEEDED_AT = "2026-12-03T00:00:00.000Z"
/** The seed time of the sync canary's scope (`0010`) and client (`0011`), added on 2026-12-08. */
export const CANARY_SEEDED_AT = "2026-12-08T00:00:00.000Z"
/** The seed time of the MCP reader's scope (`0012`) and client (`0013`), added on 2026-12-10. */
export const MCP_SEEDED_AT = "2026-12-10T00:00:00.000Z"

/**
 * What `0003_oauth_clients.sql` contained when it was generated: the two data clients and their two
 * audiences. Selecting them from the manifest by id (never by position) keeps `0003` byte for byte
 * while a missing entry fails loudly instead of silently shrinking history.
 */
export const CLIENTS_0003: readonly OAuthClientDefinition[] = Object.freeze(
	["traj-data-collector", "traj-data-web"].map((clientId) =>
		fromManifest(OAUTH_CLIENTS, (client) => client.clientId, clientId, "client"),
	),
)

/** The two audiences `0003` inserted; the relay is frozen as it was written (see frozen-relay-0003). */
export const RESOURCES_0003: readonly OAuthResourceDefinition[] = Object.freeze([
	fromManifest(OAUTH_RESOURCES, (resource) => resource.identifier, DATA_AUDIENCE, "resource"),
	RELAY_RESOURCE_0003,
])

/** The `0007` entries: the account audience and the OpenJot client. */
export const CLIENTS_0007: readonly OAuthClientDefinition[] = Object.freeze([
	fromManifest(OAUTH_CLIENTS, (client) => client.clientId, "openjot", "client"),
])
export const RESOURCES_0007: readonly OAuthResourceDefinition[] = Object.freeze([
	fromManifest(OAUTH_RESOURCES, (resource) => resource.identifier, ACCOUNT_AUDIENCE, "resource"),
])

/**
 * The `0011` entry: the sync canary, the one confidential client. It inserts no resource, because
 * its relay resource is `0003`'s, renamed by `0009` and widened by `0010`.
 */
export const CLIENTS_0011: readonly OAuthClientDefinition[] = Object.freeze([
	fromManifest(OAUTH_CLIENTS, (client) => client.clientId, "traj-sync-canary", "client"),
])
export const RESOURCES_0011: readonly OAuthResourceDefinition[] = Object.freeze([])

/**
 * The `0013` entry: the MCP reader, the second confidential client. It inserts no resource,
 * because its relay resource is `0003`'s, renamed by `0009` and widened by `0010` and `0012`.
 */
export const CLIENTS_0013: readonly OAuthClientDefinition[] = Object.freeze([
	fromManifest(OAUTH_CLIENTS, (client) => client.clientId, "traj-mcp", "client"),
])
export const RESOURCES_0013: readonly OAuthResourceDefinition[] = Object.freeze([])

function fromManifest<T>(
	items: readonly T[],
	key: (item: T) => string,
	wanted: string,
	what: string,
): T {
	const found = items.find((item) => key(item) === wanted)
	if (found === undefined) throw new Error(`${what} ${wanted} is missing from the manifest`)
	return found
}
