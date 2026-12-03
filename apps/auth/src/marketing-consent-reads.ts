/**
 * The two read endpoints of the marketing consent record: the latest answer, and the whole
 * history newest first. The history is paged, because the adapter's default page is 100 rows and a
 * history missing an answer is a history the person cannot check.
 */
import { createAuthEndpoint, sessionMiddleware } from "better-auth/api"
import { consentView, type StoredConsent } from "./core/marketing-consent-rules"
import { findAllPages } from "./oauth/adapter"

/** The adapter fields the latest read calls, so a caller can pass Better Auth's own adapter. */
type ConsentAdapter = {
	findMany: (input: {
		model: string
		where: { field: string; value: string }[]
		sortBy: { field: string; direction: "asc" | "desc" }
		limit: number
	}) => Promise<unknown>
}

/**
 * The person's latest answer. The query asks for one row, newest first: the adapter's default read
 * page is 100 rows, so reading the history and taking the last row would ignore every answer after
 * the hundredth.
 */
async function latestConsent(
	ctx: { context: { adapter: ConsentAdapter } },
	userId: string,
): Promise<StoredConsent | null> {
	const rows = await ctx.context.adapter.findMany({
		model: "marketingConsent",
		where: [{ field: "userId", value: userId }],
		sortBy: { field: "givenAt", direction: "desc" },
		limit: 1,
	})
	const latest = Array.isArray(rows) ? (rows[0] as StoredConsent | undefined) : undefined
	return latest ?? null
}

/** The person's latest answer, or `consent: null` when they have never answered. */
export const getMarketingConsent = createAuthEndpoint(
	"/marketing-consent",
	{ method: "GET", use: [sessionMiddleware] },
	async (ctx) => {
		const latest = await latestConsent(ctx, ctx.context.session.user.id)
		return ctx.json({ consent: consentView(latest) })
	},
)

/** Every answer for the person, newest first. */
export const getMarketingConsentHistory = createAuthEndpoint(
	"/marketing-consent/history",
	{ method: "GET", use: [sessionMiddleware] },
	async (ctx) => {
		const rows = await findAllPages<StoredConsent>(ctx, "marketingConsent", [
			{ field: "userId", value: ctx.context.session.user.id },
		])
		const history = rows.map((row) => consentView(row)).filter((view) => view !== null)
		history.sort((left, right) => (right.givenAt ?? "").localeCompare(left.givenAt ?? ""))
		return ctx.json({ history })
	},
)
