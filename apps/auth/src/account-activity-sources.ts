/**
 * The Activity log's four reads (ADR 0013): sign-ins, app approvals and consent answers from this
 * Worker's own rows, MCP issuance events through the `MCP` binding. A source that cannot be read
 * contributes nothing; the endpoint merges what answered.
 */
import { type McpInput, mcpStatusFor } from "./account-mcp-admin"
import type { ActivityEvent } from "./core/activity"
import { adapterOf, findAllPages } from "./oauth/adapter"
import { asIsoString } from "./oauth/format"

type StoredSession = { readonly createdAt?: unknown; readonly userAgent?: unknown }
type StoredConsent = {
	readonly clientId?: unknown
	readonly createdAt?: unknown
	readonly givenAt?: unknown
	readonly optedIn?: unknown
}
type StoredClient = { readonly name?: unknown }

/** Recent sign-ins, newest first readings capped by the query itself: the log shows the last fifty. */
export async function signInEvents(
	ctx: { context: unknown },
	userId: string,
): Promise<readonly ActivityEvent[]> {
	try {
		const rows = (await adapterOf(ctx).findMany({
			model: "session",
			where: [{ field: "userId", value: userId }],
			sortBy: { field: "createdAt", direction: "desc" },
			limit: 50,
		})) as StoredSession[]
		return rows.flatMap((row) => {
			const at = asIsoString(row.createdAt)
			if (at === null) return []
			const detail = typeof row.userAgent === "string" ? row.userAgent.slice(0, 60) : undefined
			return [{ kind: "sign-in" as const, at, ...(detail === undefined ? {} : { detail }) }]
		})
	} catch {
		return []
	}
}

/** Every app approval, named by its client's display name where the row can be read. */
export async function grantEvents(
	ctx: { context: unknown },
	userId: string,
): Promise<readonly ActivityEvent[]> {
	try {
		const rows = await findAllPages<StoredConsent>(ctx, "oauthConsent", [
			{ field: "userId", value: userId },
		])
		return await Promise.all(
			rows.flatMap((row) => {
				const at = asIsoString(row.createdAt)
				const clientId = typeof row.clientId === "string" ? row.clientId : undefined
				if (at === null || clientId === undefined) return []
				return [grantEvent(ctx, clientId, at)]
			}),
		)
	} catch {
		return []
	}
}

async function grantEvent(
	ctx: { context: unknown },
	clientId: string,
	at: string,
): Promise<ActivityEvent> {
	let detail = clientId
	try {
		const client = (await adapterOf(ctx).findOne({
			model: "oauthClient",
			where: [{ field: "clientId", value: clientId }],
		})) as StoredClient | null
		if (typeof client?.name === "string" && client.name !== "") detail = client.name
	} catch {
		// The client id stands in for its name; the row is still the person's fact.
	}
	return { kind: "grant", at, detail }
}

/** Every marketing-consent answer, yes or no as it was given. */
export async function consentEvents(
	ctx: { context: unknown },
	userId: string,
): Promise<readonly ActivityEvent[]> {
	try {
		const rows = await findAllPages<StoredConsent>(ctx, "marketingConsent", [
			{ field: "userId", value: userId },
		])
		return rows.flatMap((row) => {
			const at = asIsoString(row.givenAt)
			if (at === null) return []
			const optedIn = row.optedIn === true || row.optedIn === 1
			return [{ kind: optedIn ? ("consent-yes" as const) : ("consent-no" as const), at }]
		})
	} catch {
		return []
	}
}

/** The MCP issuance events, when the binding answers; nothing when it does not. */
export async function mcpEvents(
	input: McpInput,
	userId: string,
): Promise<readonly ActivityEvent[]> {
	const status = await mcpStatusFor(input, userId)
	if (!status.available) return []
	return status.events.map((event) => ({
		kind: event.kind === "issued" ? ("mcp-issued" as const) : ("mcp-revoked" as const),
		at: event.at,
	}))
}
