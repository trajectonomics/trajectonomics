/**
 * The D1 side of a product-update send: the joined recipient rows, the ledger row that makes one
 * `updateId` idempotent, and the JSON answer shape (ADR 0009).
 */
import type { D1Database } from "@cloudflare/workers-types"
import type { ConsentJoinRow, SendRecipient } from "../core/marketing-send-rules"

/** JSON with the one cache rule every marketing answer carries. */
export function json(body: unknown, status: number): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			"content-type": "application/json; charset=utf-8",
			"cache-control": "no-store",
		},
	})
}

/** The body as JSON, or a marker when it is not JSON at all. */
export async function parseJsonBody(
	request: Request,
): Promise<{ readonly ok: true; readonly value: unknown } | { readonly ok: false }> {
	try {
		return { ok: true, value: await request.json() }
	} catch {
		return { ok: false }
	}
}

/** True when the error came from the `marketingSend` primary key, so the update already ran. */
function isUniqueConflict(error: unknown): boolean {
	const message = error instanceof Error ? error.message : String(error)
	return /unique/i.test(message)
}

/** The joined rows the recipient rule reads. */
export async function recipientRows(db: D1Database): Promise<readonly ConsentJoinRow[]> {
	const { results } = await db
		.prepare(
			'select "user"."id" as "userId", "user"."email" as "email", "marketingConsent"."optedIn" as "optedIn", "marketingConsent"."language" as "language", "marketingConsent"."givenAt" as "givenAt", "marketingConsent"."withdrawnAt" as "withdrawnAt", "marketingConsent"."id" as "consentId" from "user" inner join "marketingConsent" on "marketingConsent"."userId" = "user"."id"',
		)
		.all<ConsentJoinRow>()
	return results
}

/** How many recipients each language will get. */
export function languageCounts(recipients: readonly SendRecipient[]): {
	readonly en: number
	readonly th: number
} {
	let en = 0
	let th = 0
	for (const recipient of recipients) {
		if (recipient.language === "th") th += 1
		else en += 1
	}
	return { en, th }
}

/** Whether the ledger row could be claimed: `conflict` means this update already started. */
export type StartOutcome = "started" | "conflict" | "failed"

/** Claim the update before the first email, so a duplicate cannot send twice. */
export async function startSend(
	db: D1Database,
	id: string,
	startedAt: string,
	recipientCount: number,
): Promise<StartOutcome> {
	try {
		await db
			.prepare(
				'insert into "marketingSend" ("id", "startedAt", "completedAt", "recipientCount", "sentCount", "failedCount") values (?, ?, null, ?, 0, 0)',
			)
			.bind(id, startedAt, recipientCount)
			.run()
		return "started"
	} catch (error) {
		return isUniqueConflict(error) ? "conflict" : "failed"
	}
}

/** Record the outcome of a send that delivered at least one message. */
export async function finishSend(
	db: D1Database,
	id: string,
	sentCount: number,
	failedCount: number,
	completedAt: string,
): Promise<void> {
	await db
		.prepare(
			'update "marketingSend" set "sentCount" = ?, "failedCount" = ?, "completedAt" = ? where "id" = ?',
		)
		.bind(sentCount, failedCount, completedAt, id)
		.run()
}

/** Drop a ledger row whose send delivered nothing, so the operator can retry it. */
export async function removeSend(db: D1Database, id: string): Promise<void> {
	await db.prepare('delete from "marketingSend" where "id" = ?').bind(id).run()
}
