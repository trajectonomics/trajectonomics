/** `/oauth2/token`: the one-resource gate plus the normalized `grant_type` and refresh checks. */
import { APIError } from "better-auth/api"
import { grantTypeDecision } from "../core/grant-type"
import { clientCredentialsResourceRejection, resourceValues } from "../core/resource-request"
import { OAUTH_RESOURCES } from "../core/resources"
import { rejectRefresh } from "./refresh"
import type { OAuthHookOptions } from "./request"
import { checkResourceCount } from "./resource-gate"
import { readField } from "./values"

type TokenHookContext = {
	context: unknown
	body?: unknown
	query?: unknown
	headers?: Headers | undefined
	request?: Request | undefined
}

const CONFIGURED_RESOURCES = OAUTH_RESOURCES.map((resource) => resource.identifier)

export async function checkTokenRequest(
	ctx: TokenHookContext,
	options: OAuthHookOptions,
): Promise<void> {
	const values = await checkResourceCount(ctx)
	const decision = grantTypeDecision(readField(ctx.body, "grant_type"))
	if (decision.rejection !== null) {
		throw new APIError("BAD_REQUEST", {
			error: "invalid_request",
			error_description:
				decision.rejection === "grant-type-padded"
					? "grant_type must not carry surrounding whitespace"
					: "grant_type is required",
		})
	}
	// The library reads `resource` from the form body only, so this rule reads the body too: a value
	// in the query string alone is no resource to the library (ADR 0010).
	const rejection = clientCredentialsResourceRejection({
		grantType: decision.grantType,
		bodyValues: resourceValues(readField(ctx.body, "resource")),
		known: CONFIGURED_RESOURCES,
	})
	if (rejection !== null) {
		throw new APIError("BAD_REQUEST", {
			error: "invalid_target",
			error_description: "a client_credentials request must name one configured resource",
		})
	}
	// The normalized value is what both branches compare. A padded value was rejected above,
	// so it can never skip the refresh checks the way the raw `=== "refresh_token"` test did.
	if (decision.grantType === "refresh_token") await rejectRefresh(ctx, values, options)
}
