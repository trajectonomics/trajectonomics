import { expect, test } from "bun:test"
import { donationForm, donationMeta, JPEG, PNG, WEBP } from "./support/bodies"
import { EXPIRES, harness } from "./support/env"
import { jsonRequest, multipartRequest, send } from "./support/request"

test("a donation without an image answers 201 and stores no image key", async () => {
	const h = harness({ notify: false })
	const answer = await send(
		h,
		await multipartRequest("/v1/donations", donationForm(donationMeta())),
	)
	expect(answer.status).toBe(201)
	expect(answer.body["kind"]).toBe("donation")
	expect(answer.body["image"]).toBe(false)
	expect(answer.body["expiresOn"]).toBe(EXPIRES)
	const row = h.db.database
		.prepare(
			"select image_key, chosen_bank, guessed_bank, masked_text from submission where id = ?",
		)
		.get(answer.body["id"] as string) as Record<string, unknown>
	expect(row["image_key"]).toBeNull()
	expect(row["chosen_bank"]).toBe("scb")
	expect(row["guessed_bank"]).toBe("kbank")
	expect(row["masked_text"]).toBe("•••-•••-5678")
	expect(h.images.objects.size).toBe(0)
})

test("a JPEG image is accepted and written before its row", async () => {
	const h = harness({ notify: false })
	const answer = await send(
		h,
		await multipartRequest(
			"/v1/donations",
			donationForm(donationMeta(), { bytes: JPEG, type: "image/jpeg" }),
		),
	)
	expect(answer.status).toBe(201)
	expect(answer.body["image"]).toBe(true)
	const id = answer.body["id"] as string
	const key = `donation/${id}.jpg`
	expect(h.images.objects.get(key)?.type).toBe("image/jpeg")
	const row = h.db.database.prepare("select image_key from submission where id = ?").get(id) as {
		image_key: string
	}
	expect(row["image_key"]).toBe(key)
})

test("a WebP image is accepted and keyed as .webp", async () => {
	const h = harness({ notify: false })
	const answer = await send(
		h,
		await multipartRequest(
			"/v1/donations",
			donationForm(donationMeta(), { bytes: WEBP, type: "image/webp" }),
		),
	)
	expect(answer.status).toBe(201)
	expect(answer.body["image"]).toBe(true)
	const key = `donation/${answer.body["id"] as string}.webp`
	expect(h.images.objects.get(key)?.type).toBe("image/webp")
})

test("a PNG image is refused with 415 and stores nothing", async () => {
	const h = harness({ notify: false })
	const answer = await send(
		h,
		await multipartRequest(
			"/v1/donations",
			donationForm(donationMeta(), { bytes: PNG, type: "image/png" }),
		),
	)
	expect(answer.status).toBe(415)
	expect(answer.body).toEqual({ error: "unsupported_media_type" })
	expect(h.db.database.prepare("select count(*) as n from submission").get()).toEqual({ n: 0 })
	expect(h.images.objects.size).toBe(0)
})

test("an image over 512 KiB is 413", async () => {
	const big = new Uint8Array(512 * 1024 + 1)
	big.set(JPEG)
	const answer = await send(
		harness({ notify: false }),
		await multipartRequest(
			"/v1/donations",
			donationForm(donationMeta(), { bytes: big, type: "image/jpeg" }),
		),
	)
	expect(answer.status).toBe(413)
	expect(answer.body).toEqual({ error: "too_large" })
})

test("a maskedText still holding an account number is 422", async () => {
	const h = harness({ notify: false })
	const answer = await send(
		h,
		await multipartRequest(
			"/v1/donations",
			donationForm(donationMeta({ maskedText: "paid to 123-4-56789-0 today" })),
		),
	)
	expect(answer.status).toBe(422)
	expect(answer.body).toEqual({ error: "unmasked_digits" })
	expect(h.db.database.prepare("select count(*) as n from submission").get()).toEqual({ n: 0 })
})

test("an unmasked album name is 422 too", async () => {
	const answer = await send(
		harness({ notify: false }),
		await multipartRequest(
			"/v1/donations",
			donationForm(donationMeta({ albumName: "081 234 5678" })),
		),
	)
	expect(answer.status).toBe(422)
	expect(answer.body).toEqual({ error: "unmasked_digits" })
})

test("an unknown multipart part is 400 unknown_field", async () => {
	const form = donationForm(donationMeta())
	form.set("extra", "no")
	const answer = await send(
		harness({ notify: false }),
		await multipartRequest("/v1/donations", form),
	)
	expect(answer.status).toBe(400)
	expect(answer.body).toEqual({ error: "unknown_field" })
})

test("a JSON body on the donation route is 415", async () => {
	const answer = await send(
		harness({ notify: false }),
		jsonRequest("/v1/donations", donationMeta()),
	)
	expect(answer.status).toBe(415)
	expect(answer.body).toEqual({ error: "unsupported_media_type" })
})

test("a non-integer maskVersion is 400", async () => {
	const answer = await send(
		harness({ notify: false }),
		await multipartRequest("/v1/donations", donationForm(donationMeta({ maskVersion: 1.5 }))),
	)
	expect(answer.status).toBe(400)
	expect(answer.body).toEqual({ error: "invalid_mask_version" })
})
