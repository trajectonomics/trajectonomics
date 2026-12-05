/** Every size and cap from ADR 0001, decision 8, in one place. */

/** A feedback body: 8 KiB of JSON. */
export const FEEDBACK_BODY_LIMIT = 8 * 1024

/** A donation body: 640 KiB of multipart, the meta part and the image together. */
export const DONATION_BODY_LIMIT = 640 * 1024

/** The donation `meta` part: 16 KiB of JSON text. */
export const META_LIMIT = 16 * 1024

/** A receipt status or delete body: at most 100 receipts. */
export const RECEIPTS_BODY_LIMIT = 16 * 1024

/** An internal body: at most 100 receipts or ids. */
export const INTERNAL_BODY_LIMIT = 16 * 1024

/** The blurred image part: 512 KiB. */
export const IMAGE_LIMIT = 512 * 1024

/** A feedback message: 4000 characters after trimming. */
export const MESSAGE_LIMIT = 4000

/** A donation's masked OCR text: 8000 characters and 200 lines. */
export const MASKED_TEXT_LIMIT = 8000
export const MASKED_TEXT_LINES = 200

/** A donation's album name: 100 characters. */
export const ALBUM_NAME_LIMIT = 100

/** A platform string: printable ASCII, at most 40 characters. */
export const PLATFORM_LIMIT = 40

/** A reply email address: ASCII, at most 254 characters. */
export const REPLY_EMAIL_LIMIT = 254

/** Receipts in one status, delete, attach or internal delete request. */
export const RECEIPTS_MAX = 100

/** Daily caps counted in D1 per UTC day. */
export const DAILY_FEEDBACK_CAP = 300
export const DAILY_DONATION_CAP = 500
export const DAILY_IMAGE_CAP = 200

/** Email notices sent per UTC day. */
export const NOTICE_DAILY_CAP = 50

/** The hourly sweep: rows per batch and batches per tick. */
export const SWEEP_BATCH = 100
export const SWEEP_MAX_BATCHES = 5

/** Sent with `503 daily_cap` so a client retries after the next UTC day is near. */
export const RETRY_AFTER_SECONDS = 3600
