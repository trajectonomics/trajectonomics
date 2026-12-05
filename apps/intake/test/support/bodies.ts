import type { Harness } from "./env"
import { jsonRequest, send } from "./request"

/** A valid, entirely synthetic feedback body. */
export function feedbackBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		app: "openjot",
		appVersion: "1.2.3",
		platform: "Android 14",
		lang: "en",
		message: "Synthetic feedback",
		replyEmail: "person@example.test",
		...overrides,
	}
}

/** A valid, entirely synthetic donation meta body. */
export function donationMeta(overrides: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		app: "openjot",
		appVersion: "1.2.3",
		platform: "Android 14",
		lang: "en",
		maskVersion: 1,
		qrBankCode: "123",
		albumName: "Synthetic album",
		guessedBank: "kbank",
		chosenBank: "scb",
		maskedText: "•••-•••-5678",
		...overrides,
	}
}

export const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x00, 0x00, 0x00])
export const WEBP = new TextEncoder().encode("RIFF\u0000\u0000\u0000\u0000WEBPdata")
export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

export function donationForm(meta: unknown, image?: { bytes: Uint8Array; type: string }): FormData {
	const form = new FormData()
	form.set("meta", JSON.stringify(meta))
	if (image !== undefined)
		form.append("image", new Blob([image.bytes], { type: image.type }), "image")
	return form
}

export type Receipt = { id: string; secret: string }

/** Posts one valid feedback and returns its receipt. */
export async function createFeedback(
	harness: Harness,
	body: Record<string, unknown> = {},
): Promise<Receipt> {
	const answer = await send(harness, jsonRequest("/v1/feedback", feedbackBody(body)))
	return { id: answer.body["id"] as string, secret: answer.body["secret"] as string }
}
