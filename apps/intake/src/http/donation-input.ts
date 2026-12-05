import { unmaskedRun } from "../core/digits"
import type { ErrorCode } from "../core/errors"
import { DONATION_BODY_LIMIT, META_LIMIT } from "../core/limits"
import { donationSchema } from "../core/schema"
import { parseBody } from "../core/validate"
import { readMultipart } from "./body"
import { type DonationImage, imageFrom } from "./donation-image"

export type DonationMeta = ReturnType<typeof donationSchema.parse>
export type DonationInput = { meta: DonationMeta; image: DonationImage | null }
export type DonationRead = { ok: true; value: DonationInput } | { ok: false; code: ErrorCode }

const PARTS = new Set(["meta", "image"])

function onlyKnownParts(form: FormData): boolean {
	return [...new Set(form.keys())].every((key) => PARTS.has(key))
}

type MetaRead = { ok: true; meta: DonationMeta } | { ok: false; code: ErrorCode }

function metaFrom(form: FormData): MetaRead {
	if (!onlyKnownParts(form)) return { ok: false, code: "unknown_field" }
	const meta = form.get("meta")
	if (typeof meta !== "string") return { ok: false, code: "invalid_meta" }
	if (new TextEncoder().encode(meta).byteLength > META_LIMIT)
		return { ok: false, code: "too_large" }
	let value: unknown
	try {
		value = JSON.parse(meta)
	} catch {
		return { ok: false, code: "invalid_json" }
	}
	const parsed = parseBody(donationSchema, value)
	return parsed.ok ? { ok: true, meta: parsed.value } : { ok: false, code: parsed.code }
}

/** True when the masked text or the album name still holds a run of five digits or more. */
function digitsRefused(meta: DonationMeta): boolean {
	if (unmaskedRun(meta.maskedText) !== null) return true
	return meta.albumName !== null && unmaskedRun(meta.albumName) !== null
}

/** The multipart donation body: the `meta` part, the optional image part, and no other part. */
export async function readDonation(request: Request): Promise<DonationRead> {
	const multipart = await readMultipart(request, DONATION_BODY_LIMIT)
	if (!multipart.ok) return { ok: false, code: multipart.code }
	const meta = metaFrom(multipart.form)
	if (!meta.ok) return meta
	if (digitsRefused(meta.meta)) return { ok: false, code: "unmasked_digits" }
	const image = await imageFrom(multipart.form)
	if (!image.ok) return { ok: false, code: image.code }
	return { ok: true, value: { meta: meta.meta, image: image.image } }
}
