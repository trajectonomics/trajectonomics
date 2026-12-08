import { clientCredentialsScopesOf, type OAuthClientDefinition } from "../src/core/clients"

/** The `oauthClient` VALUES list, encoded as Better Auth's SQLite adapter writes it. */
export function clientValues(client: OAuthClientDefinition, timestamp: string): string {
	return [
		quote(`client_${client.clientId}`),
		quote(client.clientId),
		// No client secret: a confidential client proves itself with its public key (ADR 0010).
		"null",
		"null",
		"0",
		client.skipConsent ? "1" : "0",
		"0",
		"null",
		quote(JSON.stringify(client.scopes)),
		listOrNull(clientCredentialsScopesOf(client)),
		"null",
		quote(timestamp),
		quote(timestamp),
		quote(client.name),
		"null",
		"null",
		"null",
		"null",
		"null",
		"null",
		"null",
		"null",
		quote(JSON.stringify(client.redirectUris)),
		"null",
		"null",
		"0",
		quote(client.tokenEndpointAuthMethod),
		quote(client.applicationType),
		client.jwks === undefined ? "null" : quote(JSON.stringify(client.jwks)),
		"null",
		quote(JSON.stringify(client.grantTypes)),
		quote(JSON.stringify(client.responseTypes)),
		client.requirePkce ? "1" : "0",
		"0",
		"null",
		"null",
	].join(", ")
}

/**
 * An empty list is written as NULL, the value `0003` and `0007` already hold, so those files
 * regenerate byte for byte.
 */
function listOrNull(values: readonly string[]): string {
	return values.length === 0 ? "null" : quote(JSON.stringify(values))
}

export function quote(value: string): string {
	return `'${value.replaceAll("'", "''")}'`
}

export function slug(value: string): string {
	return value.replaceAll(/[^a-zA-Z0-9]+/g, "_").replaceAll(/^_+|_+$/g, "")
}
