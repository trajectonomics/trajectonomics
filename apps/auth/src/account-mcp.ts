/**
 * The MCP issuance endpoints (ADR 0013), served at `/api/auth/account/mcp`: the session-scoped
 * status, issue and revoke the Account page's MCP panel makes. Issuing mints an opaque token
 * here, sends only its SHA-256 hash to the MCP server through the `MCP` service binding, and
 * shows the token once. Without the binding or the shared secret every answer is the unavailable
 * shape, and nothing is issued — the operator-provisioned `MCP_TOKENS` path is unaffected.
 */
import { createAuthEndpoint, sessionMiddleware } from "better-auth/api"
import { NO_STORE } from "./account-api-http"
import {
	ADMIN_URL,
	adminCall,
	configured,
	hashOf,
	type McpInput,
	mcpStatusFor,
	tokenOf,
} from "./account-mcp-admin"
import {
	issuedViewOf,
	issueWindowOf,
	MCP_UNAVAILABLE,
	type McpAccountAnswer,
} from "./core/mcp-account"

/** `GET /account/mcp`: the signed-in person's issued tokens and issuance events, hash-free. */
export function accountMcpStatus(input: McpInput) {
	return createAuthEndpoint(
		"/account/mcp",
		{ method: "GET", use: [sessionMiddleware] },
		async (ctx) => {
			const answer = await mcpStatusFor(input, ctx.context.session.user.id)
			ctx.setHeader("Cache-Control", NO_STORE)
			return ctx.json(answer)
		},
	)
}

/** `POST /account/mcp`: issue a fresh token, revoking the one it replaces. The token shows once. */
export function accountMcpIssue(input: McpInput) {
	return createAuthEndpoint(
		"/account/mcp",
		{ method: "POST", use: [sessionMiddleware] },
		async (ctx) => {
			const answer = await issueFor(input, ctx.context.session.user.id)
			ctx.setHeader("Cache-Control", NO_STORE)
			return ctx.json(answer)
		},
	)
}

/** `DELETE /account/mcp`: revoke the person's active MCP token, if one is live. */
export function accountMcpRevoke(input: McpInput) {
	return createAuthEndpoint(
		"/account/mcp",
		{ method: "DELETE", use: [sessionMiddleware] },
		async (ctx) => {
			const answer = await revokeFor(input, ctx.context.session.user.id)
			ctx.setHeader("Cache-Control", NO_STORE)
			return ctx.json(answer)
		},
	)
}

async function issueFor(
	input: McpInput,
	userId: string,
): Promise<McpAccountAnswer & { readonly token?: string }> {
	if (!configured(input)) return MCP_UNAVAILABLE
	const token = tokenOf()
	const window = issueWindowOf(Date.now())
	const registered = await adminCall(input, "POST", ADMIN_URL, {
		accountId: userId,
		tokenHash: await hashOf(token),
		...window,
	})
	if (registered === undefined) return MCP_UNAVAILABLE
	const status = await mcpStatusFor(input, userId)
	if (status.available) return { ...status, token }
	return { available: true, tokens: [issuedViewOf(window)], events: [], token }
}

async function revokeFor(input: McpInput, userId: string): Promise<McpAccountAnswer> {
	if (!configured(input)) return MCP_UNAVAILABLE
	const revoked = await adminCall(input, "DELETE", ADMIN_URL, {
		accountId: userId,
		at: Date.now(),
	})
	if (revoked === undefined) return MCP_UNAVAILABLE
	return mcpStatusFor(input, userId)
}
