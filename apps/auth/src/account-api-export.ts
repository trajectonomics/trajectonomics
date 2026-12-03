/**
 * `GET /account/export` (ADR 0008 §4): the session-scoped "Download everything" document. The
 * endpoint only reads and joins rows; the document itself is built by the pure
 * `src/core/account-export.ts`, which copies each row through an allowlist.
 */
import { createAuthEndpoint, sessionMiddleware } from "better-auth/api"
import { asDate, NO_STORE } from "./account-api-http"
import { buildAccountExport } from "./core/account-export"
import type {
	ExportConnectedApp,
	ExportPasskey,
	ExportSession,
	ExportSignInMethod,
} from "./core/account-export-rows"
import { liveSignIns, type RefreshTokenRow } from "./core/live-sign-ins"
import type { StoredConsent as MarketingConsentRow } from "./core/marketing-consent-rules"
import { REFRESH_TOKEN_ABSOLUTE_TTL_SECONDS } from "./core/resources"
import { adapterOf, findAllPages } from "./oauth/adapter"
import { findConsent, type StoredConsent as OAuthConsentRow } from "./oauth/store"

/** The endpoint; the document is built by the pure module named in the file doc. */
export const accountExport = createAuthEndpoint(
	"/account/export",
	{ method: "GET", use: [sessionMiddleware] },
	async (ctx) => {
		const userId = ctx.context.session.user.id
		const now = new Date()
		const [signInMethods, passkeys, sessions, consents, marketing] = await Promise.all([
			findAllPages<ExportSignInMethod>(ctx, "account", [{ field: "userId", value: userId }]),
			findAllPages<ExportPasskey>(ctx, "passkey", [{ field: "userId", value: userId }]),
			findAllPages<ExportSession>(ctx, "session", [{ field: "userId", value: userId }]),
			findAllPages<OAuthConsentRow>(ctx, "oauthConsent", [{ field: "userId", value: userId }]),
			findAllPages<MarketingConsentRow>(ctx, "marketingConsent", [
				{ field: "userId", value: userId },
			]),
		])
		const connectedApps = await connectedAppsOf(ctx, userId, consents, now)
		const document = buildAccountExport({
			exportedAt: now,
			account: ctx.context.session.user,
			signInMethods,
			passkeys,
			sessions,
			connectedApps,
			consentHistory: marketing,
		})
		const day = now.toISOString().slice(0, 10)
		ctx.setHeader(
			"Content-Disposition",
			`attachment; filename="trajectonomics-account-${day}.json"`,
		)
		ctx.setHeader("Cache-Control", NO_STORE)
		return ctx.json(document)
	},
)

/**
 * One connected app per client the person approved, with the client's display name and the number
 * of that client's live chains. A duplicate consent row is one app: the canonical consent decides
 * its approval time, the way the refresh hook reads it.
 */
async function connectedAppsOf(
	ctx: { context: unknown },
	userId: string,
	consents: readonly OAuthConsentRow[],
	now: Date,
): Promise<ExportConnectedApp[]> {
	const clientIds = [
		...new Set(
			consents
				.map((consent) => consent.clientId)
				.filter((clientId): clientId is string => typeof clientId === "string"),
		),
	]
	const apps: ExportConnectedApp[] = []
	for (const clientId of clientIds) {
		const consent = await findConsent(ctx, clientId, userId)
		const client = (await adapterOf(ctx).findOne({
			model: "oauthClient",
			where: [{ field: "clientId", value: clientId }],
		})) as { name?: unknown } | null
		const heads = await findAllPages<RefreshTokenRow>(ctx, "oauthRefreshToken", [
			{ field: "userId", value: userId },
			{ field: "clientId", value: clientId },
			{ field: "revoked", operator: "eq", value: null },
		])
		const approvedAt = consent === null ? null : asDate(consent.createdAt)
		apps.push({
			clientId,
			clientName: typeof client?.name === "string" ? client.name : clientId,
			approvedAt,
			scopes: consent?.scopes,
			resources: consent?.resources,
			liveSignIns: liveSignIns({
				heads,
				approvedAt,
				now,
				lifetimeSeconds: REFRESH_TOKEN_ABSOLUTE_TTL_SECONDS,
			}),
		})
	}
	return apps
}
