import { EXPIRES, TODAY } from "./env"

/** One synthetic submission's column values. Nothing here is a real person's data. */
export type SeedOptions = {
	id?: string
	kind?: "feedback" | "donation"
	secret?: string
	secretHash?: string
	ownerSub?: string | null
	app?: string
	appVersion?: string
	platform?: string | null
	lang?: "en" | "th"
	createdOn?: string
	expiresOn?: string
	read?: number
	message?: string | null
	replyEmail?: string | null
	notified?: number
	maskVersion?: number | null
	qrBankCode?: string | null
	albumName?: string | null
	guessedBank?: string | null
	chosenBank?: string | null
	maskedText?: string | null
	imageKey?: string | null
}

const SQL =
	"insert into submission (id, kind, secret_hash, owner_sub, app, app_version, platform, lang, " +
	"created_on, expires_on, read, message, reply_email, notified, mask_version, qr_bank_code, " +
	"album_name, guessed_bank, chosen_bank, masked_text, image_key) " +
	"values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"

function pick<T>(value: T | undefined, fallback: T): T {
	return value === undefined ? fallback : value
}

function tail(options: SeedOptions, kind: "feedback" | "donation"): unknown[] {
	const read = pick(options.read, 0)
	const notified = pick(options.notified, 0)
	if (kind === "feedback") {
		return [
			read,
			pick(options.message, "Synthetic feedback"),
			pick(options.replyEmail, null),
			notified,
			null,
			null,
			null,
			null,
			null,
			null,
			null,
		]
	}
	return [
		read,
		null,
		null,
		notified,
		pick(options.maskVersion, 1),
		pick(options.qrBankCode, null),
		pick(options.albumName, null),
		pick(options.guessedBank, "kbank"),
		pick(options.chosenBank, "scb"),
		pick(options.maskedText, "•••-•••-5678"),
		pick(options.imageKey, null),
	]
}

/** The 21 bound values of one insertion, in column order. */
export function insertValues(options: SeedOptions, id: string, secretHash: string): unknown[] {
	return [
		id,
		pick(options.kind, "feedback"),
		secretHash,
		pick(options.ownerSub, null),
		pick(options.app, "openjot"),
		pick(options.appVersion, "1.2.3"),
		pick(options.platform, null),
		pick(options.lang, "en"),
		pick(options.createdOn, TODAY),
		pick(options.expiresOn, EXPIRES),
		...tail(options, pick(options.kind, "feedback")),
	]
}

export const INSERT_SQL = SQL
