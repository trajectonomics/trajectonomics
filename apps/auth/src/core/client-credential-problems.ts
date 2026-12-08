import {
	CLIENT_CREDENTIALS_GRANT,
	clientCredentialsScopesOf,
	type OAuthClientDefinition,
} from "./clients"
import { MACHINE_SCOPES, USER_DELEGATED_SCOPES } from "./resources"

/** The members of a JWK that carry key material. A public key set never holds one (RFC 7517 §9.1). */
const PRIVATE_JWK_MEMBERS: readonly string[] = ["d", "p", "q", "dp", "dq", "qi", "oth", "k"]

/**
 * The texts of the credential rules a client breaks, and an empty list when it breaks none. A public
 * client has no key set and no machine grant. A private_key_jwt client holds public keys only. A
 * client_credentials scope belongs to a confidential client that holds the grant, and it is one of
 * the client's own scopes that a person cannot delegate.
 */
export function credentialProblemTexts(client: OAuthClientDefinition): string[] {
	return [
		...keyProblemTexts(client),
		...machineScopeProblemTexts(client),
		...personScopeProblemTexts(client),
	]
}

/** A machine-only scope in a client a person can use would reach a person's grant (ADR 0010). */
function personScopeProblemTexts(client: OAuthClientDefinition): string[] {
	const machineOnly =
		client.tokenEndpointAuthMethod !== "none" &&
		client.grantTypes.every((grant) => grant === CLIENT_CREDENTIALS_GRANT)
	if (machineOnly) return []
	return client.scopes
		.filter((scope) => MACHINE_SCOPES.includes(scope))
		.map(
			(scope) => `scope ${scope} is for machines only and needs a client_credentials-only client`,
		)
}

function keyProblemTexts(client: OAuthClientDefinition): string[] {
	const texts: string[] = []
	if (client.tokenEndpointAuthMethod === "none") {
		if (client.jwks !== undefined) texts.push("a public client has no jwks")
		if (client.grantTypes.includes(CLIENT_CREDENTIALS_GRANT)) {
			texts.push("a public client cannot use the client_credentials grant")
		}
	} else if (client.jwks === undefined) {
		texts.push("a private_key_jwt client needs a jwks")
	} else if (client.jwks.keys.some((key) => PRIVATE_JWK_MEMBERS.some((member) => member in key))) {
		texts.push("jwks must hold public keys only")
	}
	return texts
}

function machineScopeProblemTexts(client: OAuthClientDefinition): string[] {
	const texts: string[] = []
	const scopes = clientCredentialsScopesOf(client)
	if (scopes.length === 0) return texts
	if (client.tokenEndpointAuthMethod === "none") {
		texts.push("a public client cannot hold client_credentials scopes")
	}
	if (!client.grantTypes.includes(CLIENT_CREDENTIALS_GRANT)) {
		texts.push("client_credentials scopes need the client_credentials grant")
	}
	for (const scope of scopes) {
		if (USER_DELEGATED_SCOPES.includes(scope)) {
			texts.push(`scope ${scope} is user-delegated and cannot be a client_credentials scope`)
		} else if (!client.scopes.includes(scope)) {
			texts.push(`client_credentials scope ${scope} is not one of its scopes`)
		}
	}
	return texts
}
