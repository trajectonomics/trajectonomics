/**
 * The account API plugin (ADR 0008): the bearer endpoint OpenJot calls for its Live Sign-in count,
 * the session-scoped export the account page downloads, and the session-scoped sync read the Sync
 * panel makes. ADR 0013 adds the MCP issuance endpoints and the Activity log beside them. The
 * paths stay in the endpoint modules so each can carry its own doc comment and tests.
 */
import type { Fetcher } from "@cloudflare/workers-types"
import { accountActivity } from "./account-activity"
import { accountExport } from "./account-api-export"
import { accountSignIns } from "./account-api-sign-ins"
import { accountMcpIssue, accountMcpRevoke, accountMcpStatus } from "./account-mcp"
import type { McpInput } from "./account-mcp-admin"
import { accountSync } from "./account-sync"

/** The plugin: a bearer-audience read, a session-scoped download, the Sync read, MCP and Activity. */
export function accountApi(input: {
	baseURL: string
	legacyIssuers?: string | undefined
	/** The sync relay's service binding. Optional: without it the Sync panel reports unavailable. */
	relay?: Fetcher | undefined
	/** The hosted MCP server's binding and shared secret (ADR 0013). Optional: without them the MCP panel reports unavailable. */
	mcpInput?: McpInput | undefined
}) {
	const mcp: McpInput = input.mcpInput ?? {}
	return {
		id: "account-api",
		endpoints: {
			accountSignIns: accountSignIns(input),
			accountExport,
			accountSync: accountSync(input),
			accountMcpStatus: accountMcpStatus(mcp),
			accountMcpIssue: accountMcpIssue(mcp),
			accountMcpRevoke: accountMcpRevoke(mcp),
			accountActivity: accountActivity(mcp),
		},
	}
}
