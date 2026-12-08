import { clientManifestProblems } from "../src/core/client-manifest"
import { OAUTH_CLIENTS, type OAuthClientDefinition } from "../src/core/clients"
import {
	ACCOUNT_AUDIENCE,
	DATA_AUDIENCE,
	OAUTH_RESOURCES,
	type OAuthResourceDefinition,
} from "../src/core/resources"
import { clientValues, quote, slug } from "./client-sql-values"
import { RELAY_RESOURCE_0003 } from "./frozen-relay-0003"

/** Deterministic seed time for `0003`, so the generated SQL is stable history. */
export const SEEDED_AT = "2026-11-27T00:00:00.000Z"
/** The seed time of the later migration; the OpenJot client was added on 2026-12-03. */
export const OPENJOT_SEEDED_AT = "2026-12-03T00:00:00.000Z"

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

export type ClientsSqlInput = {
	readonly clients: readonly OAuthClientDefinition[]
	readonly resources: readonly OAuthResourceDefinition[]
	/** The one `createdAt`/`updatedAt` every inserted row carries. */
	readonly createdAt: string
	/** The package script that writes this file, named in its header. */
	readonly command?: string
}

/**
 * One client migration, from explicit lists. `0003_oauth_clients.sql` is generated once from
 * `CLIENTS_0003` and `RESOURCES_0003`; a later manifest change ships as its own numbered file
 * (for example `0007_openjot_client.sql`), never as a rewrite of `0003` (ADR 0002).
 */
export function clientsSql(input: ClientsSqlInput): string {
	const problems = clientManifestProblems()
	if (problems.length > 0) {
		throw new Error(`client manifest is invalid: ${JSON.stringify(problems)}`)
	}

	const command = input.command ?? "bun run clients:sql"
	const lines: string[] = [
		`-- Generated from \`${command}\` in apps/auth. Do not edit by hand.`,
		"-- First-party OAuth clients, each linked to exactly one resource (ADR 0002, gate 5).",
		"-- Public clients: no secret, no HTTP registration, no admin endpoint.",
		"",
	]

	for (const resource of input.resources) {
		lines.push(
			`insert or ignore into "oauthResource" ("id", "identifier", "name", "accessTokenTtl", "refreshTokenTtl", "signingAlgorithm", "signingKeyId", "allowedScopes", "customClaims", "dpopBoundAccessTokensRequired", "disabled", "createdAt", "updatedAt", "policyVersion", "metadata") values (` +
				[
					quote(`resource_${slug(resource.identifier)}`),
					quote(resource.identifier),
					quote(resource.name),
					String(resource.accessTokenTtl),
					"null",
					"null",
					"null",
					quote(JSON.stringify(resource.allowedScopes)),
					"null",
					"0",
					"0",
					quote(input.createdAt),
					quote(input.createdAt),
					"1",
					"null",
				].join(", ") +
				");",
		)
	}

	for (const client of input.clients) {
		lines.push(
			`insert or ignore into "oauthClient" ("id", "clientId", "clientSecret", "clientDiscoveryId", "disabled", "skipConsent", "enableEndSession", "subjectType", "scopes", "clientCredentialsScopes", "userId", "createdAt", "updatedAt", "name", "uri", "icon", "contacts", "tos", "policy", "softwareId", "softwareVersion", "softwareStatement", "redirectUris", "postLogoutRedirectUris", "backchannelLogoutUri", "backchannelLogoutSessionRequired", "tokenEndpointAuthMethod", "applicationType", "jwks", "jwksUri", "grantTypes", "responseTypes", "requirePKCE", "dpopBoundAccessTokens", "referenceId", "metadata") values (${clientValues(client, input.createdAt)});`,
		)
		lines.push(
			`insert or ignore into "oauthClientResource" ("id", "clientId", "resourceId", "metadata", "createdAt") values (` +
				[
					quote(`link_${client.clientId}_${slug(client.resource)}`),
					quote(client.clientId),
					quote(client.resource),
					"null",
					quote(input.createdAt),
				].join(", ") +
				");",
		)
	}

	return `${lines.join("\n")}\n`
}
