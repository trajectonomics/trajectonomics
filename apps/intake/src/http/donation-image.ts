import type { ErrorCode } from "../core/errors"
import { type ImageType, sniffImageType } from "../core/image"
import { IMAGE_LIMIT } from "../core/limits"

/** One donation image, already under the size cap and named by its magic bytes. */
export type DonationImage = { bytes: Uint8Array; type: ImageType }

/** The image part, when there is one: refused unless it is at most 512 KiB of JPEG or WebP. */
export async function imageFrom(
	form: FormData,
): Promise<{ ok: true; image: DonationImage | null } | { ok: false; code: ErrorCode }> {
	const part = form.get("image")
	if (part === null) return { ok: true, image: null }
	if (!(part instanceof File)) return { ok: false, code: "invalid_image" }
	if (part.size > IMAGE_LIMIT) return { ok: false, code: "too_large" }
	const bytes = new Uint8Array(await part.arrayBuffer())
	const type = sniffImageType(bytes)
	if (type === null) return { ok: false, code: "unsupported_media_type" }
	return { ok: true, image: { bytes, type } }
}
