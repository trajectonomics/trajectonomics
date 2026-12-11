import type {
	ActivityAnswer,
	ConsentHistory,
	GrantList,
	McpAccountAnswer,
	McpIssueAnswer,
	Passkey,
	SignInMethod,
	SyncAnswer,
} from "../lib/api-types"
import { request } from "./auth"

/** The Sync panel's read: the relay's spaces for the signed-in person, or `available: false`. */
export async function fetchSyncSpaces(): Promise<SyncAnswer> {
	return request<SyncAnswer>("/account/sync")
}

/** The MCP panel's read: issued tokens and issuance events, or `available: false` (ADR 0013). */
export async function fetchMcpAccount(): Promise<McpAccountAnswer> {
	return request<McpAccountAnswer>("/account/mcp")
}

/** Issues a fresh MCP token, revoking the one it replaces; the token is in this answer, once. */
export async function issueMcpToken(): Promise<McpIssueAnswer> {
	return request<McpIssueAnswer>("/account/mcp", { method: "POST", body: {} })
}

/** Revokes the person's active MCP token and answers with the status after. */
export async function revokeMcpToken(): Promise<McpAccountAnswer> {
	return request<McpAccountAnswer>("/account/mcp", { method: "DELETE" })
}

/** The Activity log: sign-ins, approvals, consent answers and MCP events, newest first. */
export async function fetchActivity(): Promise<ActivityAnswer> {
	return request<ActivityAnswer>("/account/activity")
}

export async function listGrants(): Promise<GrantList> {
	return request<GrantList>("/oauth2/grants")
}

export async function revokeGrant(id: string): Promise<void> {
	await request("/oauth2/grants/revoke", { method: "POST", body: { id } })
}

export async function listPasskeys(): Promise<Passkey[]> {
	return request<Passkey[]>("/passkey/list-user-passkeys")
}

export async function removePasskey(id: string): Promise<void> {
	await request("/passkey/delete-passkey", { method: "POST", body: { id } })
}

/** The provider accounts Better Auth holds for the signed-in person. */
export async function listSignInMethods(): Promise<readonly SignInMethod[]> {
	return request<readonly SignInMethod[]>("/list-accounts")
}

/** Every marketing-consent answer, newest first. */
export async function consentHistory(): Promise<ConsentHistory> {
	return request<ConsentHistory>("/marketing-consent/history")
}

/** The export's own header, which the page needs to name the saved file. */
type AccountExport = { readonly exportedAt: string }

/** The date in the file's name; an unreadable value falls back to today rather than a broken name. */
function exportDate(exportedAt: string): string {
	const date = new Date(exportedAt)
	const parsed = Number.isNaN(date.getTime()) ? new Date() : date
	return parsed.toISOString().slice(0, 10)
}

/**
 * Fetches the account export and saves it as a file. A failed fetch is thrown to the island, so the
 * page can say so instead of leaving a broken download behind.
 */
export async function downloadAccountExport(): Promise<void> {
	const exported = await request<AccountExport>("/account/export")
	const blob = new Blob([JSON.stringify(exported, null, 2)], { type: "application/json" })
	const url = URL.createObjectURL(blob)
	const link = document.createElement("a")
	link.href = url
	link.download = `trajectonomics-account-${exportDate(exported.exportedAt)}.json`
	document.body.append(link)
	link.click()
	link.remove()
	// The browser has taken the bytes by now; revoking on the next turn never races the save.
	setTimeout(() => URL.revokeObjectURL(url), 0)
}
