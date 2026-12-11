/**
 * `GET /account/activity` (ADR 0013), served at `/api/auth/account/activity`: the session-scoped
 * log the Account page shows. The reads live in `account-activity-sources.ts`; this endpoint
 * merges what answered with the pure rule in `core/activity`.
 */
import { createAuthEndpoint, sessionMiddleware } from "better-auth/api"
import { consentEvents, grantEvents, mcpEvents, signInEvents } from "./account-activity-sources"
import { NO_STORE } from "./account-api-http"
import type { McpInput } from "./account-mcp-admin"
import { mergeActivity } from "./core/activity"

/** The endpoint. The MCP binding and secret are optional, as on the MCP panel itself. */
export function accountActivity(input: McpInput) {
	return createAuthEndpoint(
		"/account/activity",
		{ method: "GET", use: [sessionMiddleware] },
		async (ctx) => {
			const userId = ctx.context.session.user.id
			const [signIns, grants, consents, mcp] = await Promise.all([
				signInEvents(ctx, userId),
				grantEvents(ctx, userId),
				consentEvents(ctx, userId),
				mcpEvents(input, userId),
			])
			ctx.setHeader("Cache-Control", NO_STORE)
			return ctx.json({ events: mergeActivity([...signIns, ...grants, ...consents, ...mcp]) })
		},
	)
}
