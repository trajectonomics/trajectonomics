/** The two image formats a blurred donation image may use (ADR 0001, decision 8). */

export type ImageType = "image/jpeg" | "image/webp"

function ascii(bytes: Uint8Array, offset: number, text: string): boolean {
	for (let index = 0; index < text.length; index += 1) {
		if (bytes[offset + index] !== text.charCodeAt(index)) return false
	}
	return true
}

/** The image type its magic bytes name, or null for anything else (PNG included). */
export function sniffImageType(bytes: Uint8Array): ImageType | null {
	if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
		return "image/jpeg"
	}
	if (bytes.length >= 12 && ascii(bytes, 0, "RIFF") && ascii(bytes, 8, "WEBP")) return "image/webp"
	return null
}

/** The R2 key of a donation image. */
export function imageExtension(type: ImageType): "jpg" | "webp" {
	return type === "image/jpeg" ? "jpg" : "webp"
}
