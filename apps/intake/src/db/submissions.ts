import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types"
import type { NewDonation, NewFeedback, SubmissionKind, SubmissionRow } from "../core/types"

/** Every column of `submission`, in the order the row type names them. */
export const COLUMNS =
	"id, kind, secret_hash, owner_sub, app, app_version, platform, lang, created_on, expires_on, " +
	"read, message, reply_email, notified, mask_version, qr_bank_code, album_name, guessed_bank, " +
	"chosen_bank, masked_text, image_key"

function byId(db: D1Database, id: string): D1PreparedStatement {
	return db.prepare(`select ${COLUMNS} from submission where id = ?`).bind(id)
}

/** One row by its public id, or null. */
export async function findById(db: D1Database, id: string): Promise<SubmissionRow | null> {
	return (await byId(db, id).first<SubmissionRow>()) ?? null
}

/** The rows for these ids in request order; a missing id is null. One statement per id, one batch. */
export async function findMany(
	db: D1Database,
	ids: readonly string[],
): Promise<(SubmissionRow | null)[]> {
	if (ids.length === 0) return []
	const results = await db.batch<SubmissionRow>(ids.map((id) => byId(db, id)))
	return results.map((result) => result.results[0] ?? null)
}

/** Stores a feedback row. */
export async function insertFeedback(db: D1Database, row: NewFeedback): Promise<void> {
	await db
		.prepare(
			"insert into submission (id, kind, secret_hash, app, app_version, platform, lang, " +
				"created_on, expires_on, message, reply_email) " +
				"values (?, 'feedback', ?, ?, ?, ?, ?, ?, ?, ?, ?)",
		)
		.bind(
			row.id,
			row.secretHash,
			row.app,
			row.appVersion,
			row.platform,
			row.lang,
			row.createdOn,
			row.expiresOn,
			row.message,
			row.replyEmail,
		)
		.run()
}

/** Stores a donation row; its image was written to R2 before this call. */
export async function insertDonation(db: D1Database, row: NewDonation): Promise<void> {
	await db
		.prepare(
			"insert into submission (id, kind, secret_hash, app, app_version, platform, lang, " +
				"created_on, expires_on, mask_version, qr_bank_code, album_name, guessed_bank, " +
				"chosen_bank, masked_text, image_key) " +
				"values (?, 'donation', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
		)
		.bind(
			row.id,
			row.secretHash,
			row.app,
			row.appVersion,
			row.platform,
			row.lang,
			row.createdOn,
			row.expiresOn,
			row.maskVersion,
			row.qrBankCode,
			row.albumName,
			row.guessedBank,
			row.chosenBank,
			row.maskedText,
			row.imageKey,
		)
		.run()
}

/** Marks that the feedback's email notice went out. */
export async function markNotified(db: D1Database, id: string): Promise<void> {
	await db.prepare("update submission set notified = 1 where id = ?").bind(id).run()
}

/** Deletes these rows, one statement per id inside one batch. */
export async function deleteRows(db: D1Database, ids: readonly string[]): Promise<void> {
	if (ids.length === 0) return
	await db.batch(ids.map((id) => db.prepare("delete from submission where id = ?").bind(id)))
}

/** The rows of one kind created on this UTC day, optionally only those with an image. */
export async function countDaily(
	db: D1Database,
	kind: SubmissionKind,
	createdOn: string,
	imagesOnly = false,
): Promise<number> {
	const filter = imagesOnly ? " and image_key is not null" : ""
	const row = await db
		.prepare(`select count(*) as n from submission where kind = ? and created_on = ?${filter}`)
		.bind(kind, createdOn)
		.first<{ n: number }>()
	return row?.n ?? 0
}

/** The feedback rows of this UTC day whose notice went out. */
export async function countNotices(db: D1Database, createdOn: string): Promise<number> {
	const row = await db
		.prepare(
			"select count(*) as n from submission where kind = 'feedback' " +
				"and created_on = ? and notified = 1",
		)
		.bind(createdOn)
		.first<{ n: number }>()
	return row?.n ?? 0
}
