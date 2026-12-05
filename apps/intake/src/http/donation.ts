import { DAILY_DONATION_CAP, DAILY_IMAGE_CAP, DONATION_BODY_LIMIT } from "../core/limits"
import {
	RECEIPT_ID_BYTES,
	RECEIPT_SECRET_BYTES,
	receiptHashInput,
	receiptId,
	receiptSecret,
} from "../core/receipt"
import { expiresOn, utcDate } from "../core/retention"
import { countDaily, insertDonation } from "../db/submissions"
import type { Env, RequestContext } from "../env"
import { sha256Hex } from "../store/hash"
import { deleteImage, imageKey, putImage } from "../store/images"
import { readDonation } from "./donation-input"
import { publicGate } from "./gate"
import { errorResponse, json } from "./responses"

async function capReached(env: Env, today: string, withImage: boolean): Promise<boolean> {
	if ((await countDaily(env.DB, "donation", today)) >= DAILY_DONATION_CAP) return true
	if (!withImage) return false
	return (await countDaily(env.DB, "donation", today, true)) >= DAILY_IMAGE_CAP
}

/** `POST /v1/donations`: a masked donation, its optional blurred image, and a receipt. */
export async function handleDonation(
	request: Request,
	env: Env,
	context: RequestContext,
): Promise<Response> {
	const gate = await publicGate(request, env, {
		contentType: "multipart",
		limit: DONATION_BODY_LIMIT,
		limiter: "submit",
	})
	if (!gate.ok) return gate.response
	const read = await readDonation(request)
	if (!read.ok) return errorResponse(read.code)
	const { meta, image } = read.value
	const today = utcDate(context.nowMs)
	if (await capReached(env, today, image !== null)) return errorResponse("daily_cap")
	const id = receiptId(context.randomBytes(RECEIPT_ID_BYTES))
	const secret = receiptSecret(context.randomBytes(RECEIPT_SECRET_BYTES))
	const secretHash = await sha256Hex(receiptHashInput(secret))
	const expires = expiresOn(today)
	const key = image === null ? null : imageKey(id, image.type)
	if (image !== null && key !== null) {
		try {
			await putImage(env.IMAGES, key, image.bytes, image.type)
		} catch (error) {
			console.error("intake: image put failed", error)
			return errorResponse("storage_error")
		}
	}
	try {
		await insertDonation(env.DB, {
			id,
			secretHash,
			app: meta.app,
			appVersion: meta.appVersion,
			platform: meta.platform ?? null,
			lang: meta.lang,
			createdOn: today,
			expiresOn: expires,
			maskVersion: meta.maskVersion,
			qrBankCode: meta.qrBankCode,
			albumName: meta.albumName,
			guessedBank: meta.guessedBank,
			chosenBank: meta.chosenBank,
			maskedText: meta.maskedText,
			imageKey: key,
		})
	} catch (error) {
		console.error("intake: donation insert failed", error)
		await deleteImage(env.IMAGES, key).catch(() => undefined)
		return errorResponse("storage_error")
	}
	return json({ id, secret, kind: "donation", expiresOn: expires, image: image !== null }, 201)
}
