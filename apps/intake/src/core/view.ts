import { isExpired } from "./retention"
import type { SubmissionRow } from "./types"

/** The public answer for one receipt: `held` with its fields, or `gone`. */
export function statusFor(id: string, row: SubmissionRow | null, today: string): unknown {
	if (row === null || isExpired(row.expires_on, today)) return { id, state: "gone" }
	return {
		id: row.id,
		state: "held",
		kind: row.kind,
		createdOn: row.created_on,
		expiresOn: row.expires_on,
		attached: row.owner_sub !== null,
	}
}

/** The internal list's view: every stored field except the secret hash, plus `hasImage`. */
export function internalView(row: SubmissionRow): Record<string, unknown> {
	return {
		id: row.id,
		ownerSub: row.owner_sub,
		kind: row.kind,
		app: row.app,
		appVersion: row.app_version,
		platform: row.platform,
		lang: row.lang,
		createdOn: row.created_on,
		expiresOn: row.expires_on,
		read: row.read === 1,
		message: row.message,
		replyEmail: row.reply_email,
		notified: row.notified === 1,
		maskVersion: row.mask_version,
		qrBankCode: row.qr_bank_code,
		albumName: row.album_name,
		guessedBank: row.guessed_bank,
		chosenBank: row.chosen_bank,
		maskedText: row.masked_text,
		hasImage: row.image_key !== null,
	}
}
