import { clientManifestProblems } from "../src/core/client-manifest"
import type { OAuthClientDefinition } from "../src/core/clients"
import type { OAuthResourceDefinition } from "../src/core/resources"
import { clientValues, quote, slug } from "./client-sql-values"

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
	const publicOnly = input.clients.every((client) => client.tokenEndpointAuthMethod === "none")
	const lines: string[] = [
		`-- Generated from \`${command}\` in apps/auth. Do not edit by hand.`,
		"-- First-party OAuth clients, each linked to exactly one resource (ADR 0002, gate 5).",
		publicOnly
			? "-- Public clients: no secret, no HTTP registration, no admin endpoint."
			: "-- Confidential clients (ADR 0010): a public key in jwks, no client secret, no HTTP registration.",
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
