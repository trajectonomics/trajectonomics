/**
 * The write half of the marketing consent record.
 *
 * POST appends one answer, and a withdrawal stamps `withdrawnAt` on every open opted-in row in the
 * same `DB.batch`, so one write cannot land without the other. The history is never updated other
 * than that stamp. The two reads live in `marketing-consent-reads.ts`; the rules live in
 * `src/core/marketing-consent-rules.ts`.
 */
import type { D1Database } from "@cloudflare/workers-types"
import { APIError, createAuthEndpoint, sessionMiddleware } from "better-auth/api"
import {
	CONSENT_WORDING_VERSION,
	consentView,
	parseConsentAnswer,
} from "./core/marketing-consent-rules"
import { getMarketingConsent, getMarketingConsentHistory } from "./marketing-consent-reads"
import { marketingConsentSchema } from "./marketing-consent-schema"

export function marketingConsent(input: { db: D1Database | undefined }) {
	return {
		id: "marketing-consent",
		schema: marketingConsentSchema(),
		endpoints: {
			getMarketingConsent,
			getMarketingConsentHistory,
			postMarketingConsent: createAuthEndpoint(
				"/marketing-consent",
				{ method: "POST", use: [sessionMiddleware] },
				async (ctx) => {
					const parsed = parseConsentAnswer(ctx.body)
					if ("error" in parsed) {
						throw new APIError("BAD_REQUEST", { error: parsed.error })
					}
					const db = input.db
					if (db === undefined) throw new APIError("INTERNAL_SERVER_ERROR")
					const answer = parsed.answer
					const userId = ctx.context.session.user.id
					const givenAt = new Date().toISOString()
					// One batch is one transaction in D1: the withdrawal cannot land without the answer
					// that explains it, and every open opt-in is closed in the same write.
					const closing = answer.optedIn
						? []
						: [
								db
									.prepare(
										'update "marketingConsent" set "withdrawnAt" = ? where "userId" = ? and "optedIn" = 1 and "withdrawnAt" is null',
									)
									.bind(givenAt, userId),
							]
					await db.batch([
						...closing,
						db
							.prepare(
								'insert into "marketingConsent" ("id", "userId", "optedIn", "wordingVersion", "source", "language", "givenAt", "withdrawnAt") values (?, ?, ?, ?, ?, ?, ?, null)',
							)
							.bind(
								crypto.randomUUID(),
								userId,
								answer.optedIn ? 1 : 0,
								CONSENT_WORDING_VERSION,
								answer.source,
								answer.language,
								givenAt,
							),
					])
					return ctx.json({
						consent: consentView({
							id: "",
							optedIn: answer.optedIn,
							wordingVersion: CONSENT_WORDING_VERSION,
							source: answer.source,
							language: answer.language,
							givenAt,
							withdrawnAt: null,
						}),
					})
				},
			),
		},
	}
}
