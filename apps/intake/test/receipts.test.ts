import { expect, test } from "bun:test"
import { createFeedback, donationForm, donationMeta, JPEG } from "./support/bodies"
import { EXPIRES, type Harness, harness, TODAY } from "./support/env"
import { type Answer, jsonRequest, multipartRequest, send } from "./support/request"
import { seed } from "./support/seed"

const RECEIPT = { id: "a".repeat(22), secret: "b".repeat(43) }

function status(h: Harness, receipts: unknown[]): Promise<Answer> {
	return send(h, jsonRequest("/v1/receipts/status", { receipts }))
}

function remove(h: Harness, receipts: unknown[]): Promise<Answer> {
	return send(h, jsonRequest("/v1/receipts/delete", { receipts }))
}

test("a held receipt reports its kind and dates", async () => {
	const h = harness({ notify: false })
	const receipt = await createFeedback(h)
	const answer = await status(h, [receipt])
	expect(answer.body).toEqual({
		receipts: [
			{
				id: receipt.id,
				state: "held",
				kind: "feedback",
				createdOn: TODAY,
				expiresOn: EXPIRES,
				attached: false,
			},
		],
	})
})

test("a wrong secret answers exactly like a missing id", async () => {
	const h = harness({ notify: false })
	const receipt = await createFeedback(h)
	const wrong = await status(h, [{ id: receipt.id, secret: "x".repeat(43) }])
	const missing = await status(h, [{ id: "z".repeat(22), secret: "x".repeat(43) }])
	expect(wrong.body).toEqual({ receipts: [{ id: receipt.id, state: "gone" }] })
	expect(missing.body).toEqual({ receipts: [{ id: "z".repeat(22), state: "gone" }] })
})

test("an expired row is gone", async () => {
	const h = harness({ notify: false })
	const id = await seed(h.env.DB, { secret: "s".repeat(43), expiresOn: TODAY })
	const answer = await status(h, [{ id, secret: "s".repeat(43) }])
	expect(answer.body).toEqual({ receipts: [{ id, state: "gone" }] })
	expect(h.db.database.prepare("select count(*) as n from submission").get()).toEqual({ n: 1 })
})

test("delete removes the row and is idempotent", async () => {
	const h = harness({ notify: false })
	const receipt = await createFeedback(h)
	const first = await remove(h, [receipt])
	expect(first.body).toEqual({ deleted: [receipt.id], gone: [] })
	expect(h.db.database.prepare("select count(*) as n from submission").get()).toEqual({ n: 0 })
	const second = await remove(h, [receipt])
	expect(second.body).toEqual({ deleted: [], gone: [receipt.id] })
	const after = await status(h, [receipt])
	expect(after.body).toEqual({ receipts: [{ id: receipt.id, state: "gone" }] })
})

test("delete removes the donation's image with its row", async () => {
	const h = harness({ notify: false })
	const created = await send(
		h,
		await multipartRequest(
			"/v1/donations",
			donationForm(donationMeta(), { bytes: JPEG, type: "image/jpeg" }),
		),
	)
	const receipt = {
		id: created.body["id"] as string,
		secret: created.body["secret"] as string,
	}
	const key = `donation/${receipt.id}.jpg`
	expect(h.images.objects.has(key)).toBe(true)
	const answer = await remove(h, [receipt])
	expect(answer.body).toEqual({ deleted: [receipt.id], gone: [] })
	expect(h.images.objects.has(key)).toBe(false)
	expect(h.db.database.prepare("select count(*) as n from submission").get()).toEqual({ n: 0 })
})

test("a status body of more than 100 receipts is 400", async () => {
	const many = Array.from({ length: 101 }, () => RECEIPT)
	const answer = await status(harness({ notify: false }), many)
	expect(answer.status).toBe(400)
	expect(answer.body).toEqual({ error: "invalid_receipts" })
})
