import type { R2Bucket } from "@cloudflare/workers-types"
import { type ImageType, imageExtension } from "../core/image"

/** The R2 key of a donation image: `donation/<id>.jpg` or `donation/<id>.webp`. */
export function imageKey(id: string, type: ImageType): string {
	return `donation/${id}.${imageExtension(type)}`
}

/** Writes one image, with its content type and no custom metadata. */
export async function putImage(
	bucket: R2Bucket,
	key: string,
	bytes: Uint8Array,
	type: ImageType,
): Promise<void> {
	await bucket.put(key, bytes, { httpMetadata: { contentType: type } })
}

/** Deletes these image keys in one call; an empty list is a no-op. */
export async function deleteImages(bucket: R2Bucket, keys: readonly string[]): Promise<void> {
	if (keys.length === 0) return
	await bucket.delete([...keys])
}

/** Deletes one image, or does nothing when there is none. */
export async function deleteImage(bucket: R2Bucket, key: string | null): Promise<void> {
	if (key === null) return
	await bucket.delete(key)
}
