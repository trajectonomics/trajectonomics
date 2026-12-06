/** What one submission row holds, column for column (ADR 0001, decision 3). */

export type SubmissionKind = "feedback" | "donation"
export type AppName = "openjot" | "traj" | "desktop"
export type Lang = "en" | "th"

export type SubmissionRow = {
	id: string
	kind: SubmissionKind
	secret_hash: string
	owner_sub: string | null
	app: AppName
	app_version: string
	platform: string | null
	lang: Lang
	created_on: string
	expires_on: string
	read: number
	message: string | null
	reply_email: string | null
	notified: number
	mask_version: number | null
	qr_bank_code: string | null
	album_name: string | null
	guessed_bank: string | null
	chosen_bank: string | null
	masked_text: string | null
	image_key: string | null
}

/** A feedback row about to be inserted; dates are UTC dates. */
export type NewFeedback = {
	id: string
	secretHash: string
	app: AppName
	appVersion: string
	platform: string | null
	lang: Lang
	createdOn: string
	expiresOn: string
	message: string
	replyEmail: string | null
}

/** A donation row about to be inserted; `imageKey` is null when no image was sent. */
export type NewDonation = {
	id: string
	secretHash: string
	app: "openjot"
	appVersion: string
	platform: string | null
	lang: Lang
	createdOn: string
	expiresOn: string
	maskVersion: number
	qrBankCode: string | null
	albumName: string | null
	guessedBank: string
	chosenBank: string
	maskedText: string
	imageKey: string | null
}

/** The validated feedback fields the email notice is built from. */
export type FeedbackForNotice = {
	id: string
	app: string
	appVersion: string
	platform: string | null
	lang: string
	createdOn: string
	message: string
	replyEmail: string | null
}
