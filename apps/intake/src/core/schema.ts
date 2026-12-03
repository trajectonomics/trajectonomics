import { z } from "zod"
import {
	ALBUM_NAME_LIMIT,
	MASKED_TEXT_LIMIT,
	MASKED_TEXT_LINES,
	MESSAGE_LIMIT,
	PLATFORM_LIMIT,
	RECEIPTS_MAX,
} from "./limits"
import { RECEIPT_ID_PATTERN, RECEIPT_SECRET_PATTERN } from "./receipt"

/** The only header pattern a native public client may use. */
export const CLIENT_HEADER_PATTERN = /^(openjot|traj|desktop)\/[0-9A-Za-z.+-]{1,32}$/
/** The auth user id an internal call carries. */
export const SUB_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

const VERSION_PATTERN = /^[0-9A-Za-z.+-]{1,32}$/
const BANK_PATTERN = /^[a-z0-9_]{1,32}$/
const PLATFORM_PATTERN = /^[\x20-\x7E]+$/
const QR_BANK_CODE_PATTERN = /^[0-9]{3}$/
const NO_CONTROL = (value: string): boolean => {
	for (const char of value) {
		if (char !== "\n" && char !== "\t" && /\p{Cc}/u.test(char)) return false
	}
	return true
}
const REPLY_EMAIL_ASCII = (value: string): boolean => {
	for (const char of value) {
		const code = char.codePointAt(0) ?? 0
		if (code < 0x20 || code > 0x7e) return false
	}
	return value.length <= 254
}
const REPLY_EMAIL_PATTERN = /^[^\s<>(),;:"\\[\]@]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/

const lang = z.enum(["en", "th"])
const app = z.enum(["openjot", "traj", "desktop"])
const appVersion = z.string().regex(VERSION_PATTERN)
/** Optional: a client may leave it out or send null. */
const platform = z.string().max(PLATFORM_LIMIT).regex(PLATFORM_PATTERN).nullish()
const sub = z.string().regex(SUB_PATTERN)
const receipt = z.strictObject({
	id: z.string().regex(RECEIPT_ID_PATTERN),
	secret: z.string().regex(RECEIPT_SECRET_PATTERN),
})
/** One to a hundred receipts, each id at most once. */
const receiptList = z
	.array(receipt)
	.min(1)
	.max(RECEIPTS_MAX)
	.refine((list) => new Set(list.map((item) => item.id)).size === list.length)

/** A feedback body (ADR 0001, decision 2). */
export const feedbackSchema = z.strictObject({
	app,
	appVersion,
	platform,
	lang,
	message: z.string().trim().min(1).max(MESSAGE_LIMIT).refine(NO_CONTROL),
	replyEmail: z.string().refine(REPLY_EMAIL_ASCII).regex(REPLY_EMAIL_PATTERN).nullish(),
})

/** A donation's `meta` part; `image` is the separate multipart part. */
export const donationSchema = z.strictObject({
	app: z.literal("openjot"),
	appVersion,
	platform,
	lang,
	maskVersion: z.number().int().min(1).max(1000),
	qrBankCode: z.string().regex(QR_BANK_CODE_PATTERN).nullable(),
	albumName: z.string().max(ALBUM_NAME_LIMIT).nullable(),
	guessedBank: z.string().regex(BANK_PATTERN),
	chosenBank: z.string().regex(BANK_PATTERN),
	maskedText: z
		.string()
		.min(1)
		.max(MASKED_TEXT_LIMIT)
		.refine(NO_CONTROL)
		.refine((value) => value.split("\n").length <= MASKED_TEXT_LINES),
})

/** The status, delete and attach body: one to a hundred receipts. */
export const receiptsSchema = z.strictObject({ receipts: receiptList })

export const attachSchema = z.strictObject({
	sub,
	receipts: receiptList,
})

export const listSchema = z.strictObject({ sub })

export const internalDeleteSchema = z.strictObject({
	sub,
	ids: z
		.array(z.string().regex(RECEIPT_ID_PATTERN))
		.min(1)
		.max(RECEIPTS_MAX)
		.refine((ids) => new Set(ids).size === ids.length),
})

export const forgetSchema = z.strictObject({ sub })
