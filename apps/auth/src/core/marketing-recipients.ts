/**
 * Who one send reaches. The rule reads the same append-only `marketingConsent` history the account
 * page shows: only the newest answer counts, and only when it is still open and opted in.
 */
import type { ConsentLanguage } from "./marketing-consent-rules"

/** The per-send cap, kept beside the rule that enforces it. */
export const MAX_RECIPIENTS_PER_SEND = 100

/** One joined `user` + `marketingConsent` row, as D1 returns it. */
export type ConsentJoinRow = {
	readonly userId: unknown
	readonly email: unknown
	readonly optedIn: unknown
	readonly language: unknown
	readonly givenAt: unknown
	readonly withdrawnAt: unknown
	readonly consentId: unknown
}

/** One person who should receive this send. */
export type SendRecipient = {
	readonly userId: string
	readonly email: string
	readonly language: ConsentLanguage
}

/** The millisecond a stored date stands for, or the oldest time when it cannot be read. */
function timeOf(value: unknown): number {
	if (value instanceof Date) return value.getTime()
	if (typeof value !== "string") return Number.NEGATIVE_INFINITY
	const parsed = Date.parse(value)
	return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed
}

/** `givenAt DESC, consentId DESC`: the newest answer wins, and the id breaks a same-ms tie. */
function newerFirst(left: ConsentJoinRow, right: ConsentJoinRow): number {
	const difference = timeOf(right.givenAt) - timeOf(left.givenAt)
	if (difference !== 0) return difference
	return String(right.consentId).localeCompare(String(left.consentId))
}

/** Whether the newest answer still allows one send, and the address can receive it. */
function isEligible(row: ConsentJoinRow): boolean {
	if (typeof row.userId !== "string" || row.userId === "") return false
	if (row.optedIn !== true && row.optedIn !== 1) return false
	if (row.withdrawnAt !== null) return false
	return typeof row.email === "string" && row.email.trim() !== ""
}

/** The recipient one eligible row describes. */
function recipientOf(row: ConsentJoinRow): SendRecipient | null {
	if (!isEligible(row)) return null
	return {
		userId: row.userId as string,
		email: (row.email as string).trim(),
		language: row.language === "th" ? "th" : "en",
	}
}

/** Each user's newest answer, keyed by user id. */
function newestByUser(rows: readonly ConsentJoinRow[]): Map<string, ConsentJoinRow> {
	const byUser = new Map<string, ConsentJoinRow>()
	for (const row of rows) {
		if (typeof row.userId !== "string" || row.userId === "") continue
		const existing = byUser.get(row.userId)
		if (existing === undefined || newerFirst(row, existing) < 0) byUser.set(row.userId, row)
	}
	return byUser
}

/** The capped recipients alongside the total eligible count, so a live send never drops silently. */
export type RecipientSelection = {
	readonly recipients: readonly SendRecipient[]
	readonly eligibleCount: number
}

/** Every eligible recipient among those answers, deduplicated by lowercased address. */
function allUniqueRecipients(byUser: Map<string, ConsentJoinRow>): readonly SendRecipient[] {
	const recipients: SendRecipient[] = []
	const seenEmails = new Set<string>()
	for (const row of byUser.values()) {
		const recipient = recipientOf(row)
		if (recipient === null) continue
		const key = recipient.email.toLowerCase()
		if (seenEmails.has(key)) continue
		seenEmails.add(key)
		recipients.push(recipient)
	}
	return recipients
}

/**
 * The capped recipients and the total eligible count from the joined rows the endpoint reads.
 *
 * A live send refuses when `eligibleCount > limit` instead of silently dropping people past the
 * cap and burning the `updateId`.
 */
export function partitionOptedInRecipients(
	rows: readonly ConsentJoinRow[],
	limit: number = MAX_RECIPIENTS_PER_SEND,
): RecipientSelection {
	const all = allUniqueRecipients(newestByUser(rows))
	return {
		recipients: limit <= 0 ? [] : all.slice(0, limit),
		eligibleCount: all.length,
	}
}

/**
 * The recipients of one send, from the joined rows the endpoint reads.
 *
 * A person is included only when their newest answer is opted in, still open and has a non-empty
 * email. Rows are deduplicated by user id and lowercased email, then capped at `limit`, so a second
 * account at the same address never receives two copies.
 */
export function selectOptedInRecipients(
	rows: readonly ConsentJoinRow[],
	limit: number = MAX_RECIPIENTS_PER_SEND,
): readonly SendRecipient[] {
	return partitionOptedInRecipients(rows, limit).recipients
}
