import { expect, test } from "bun:test"
import { createFeedback } from "./support/bodies"
import { type Harness, harness, TODAY } from "./support/env"
import { INTERNAL_HOST, jsonRequest, send } from "./support/request"
import { seed } from "./support/seed"

function attach(h: Harness, sub: string, receipts: unknown[]) {
	return send(
		h,
		jsonRequest(
			"/internal/v1/attach",
			{ sub, receipts },
			{ host: INTERNAL_HOST, omitClient: true },
		),
	)
}

test("attach links a free receipt, keeps it for the same account and conflicts for another", async () => {
	const h = harness({ notify: false })
	const receipt = await createFeedback(h)
	const first = await attach(h, "sub-a", [receipt])
	expect(first.status).toBe(200)
	expect(first.body).toEqual({ attached: [receipt.id], gone: [], conflict: [] })
	const owner = h.db.database
		.prepare("select owner_sub from submission where id = ?")
		.get(receipt.id) as { owner_sub: string }
	expect(owner.owner_sub).toBe("sub-a")
	const again = await attach(h, "sub-a", [receipt])
	expect(again.body).toEqual({ attached: [receipt.id], gone: [], conflict: [] })
	const other = await attach(h, "sub-b", [receipt])
	expect(other.body).toEqual({ attached: [], gone: [], conflict: [receipt.id] })
})

test("attach answers gone for a wrong secret and for an expired row", async () => {
	const h = harness({ notify: false })
	const receipt = await createFeedback(h)
	const wrong = await attach(h, "sub-a", [{ id: receipt.id, secret: "x".repeat(43) }])
	expect(wrong.body).toEqual({ attached: [], gone: [receipt.id], conflict: [] })
	const expiredId = await seed(h.env.DB, { secret: "s".repeat(43), expiresOn: TODAY })
	const expired = await attach(h, "sub-a", [{ id: expiredId, secret: "s".repeat(43) }])
	expect(expired.body).toEqual({ attached: [], gone: [expiredId], conflict: [] })
})

test("attach walks its receipts in request order", async () => {
	const h = harness({ notify: false })
	const one = await createFeedback(h)
	const two = await createFeedback(h)
	const answer = await attach(h, "sub-a", [
		one,
		{ id: "z".repeat(22), secret: "x".repeat(43) },
		two,
	])
	expect(answer.body).toEqual({ attached: [one.id, two.id], gone: ["z".repeat(22)], conflict: [] })
})

test("an unknown field in an internal body is 400 unknown_field", async () => {
	const answer = await send(
		harness({ notify: false }),
		jsonRequest(
			"/internal/v1/attach",
			{ sub: "sub-a", receipts: [], extra: true },
			{ host: INTERNAL_HOST },
		),
	)
	expect(answer.status).toBe(400)
	expect(answer.body).toEqual({ error: "unknown_field" })
})

test("attach reports a conflict when another account wins between the read and the update", async () => {
	const h = harness({ notify: false })
	const receipt = await createFeedback(h)
	const db = h.env.DB
	const batch = db.batch.bind(db)
	// Another account attaches the row after attach has read it, just before its update runs.
	db.batch = (async (statements: Parameters<typeof db.batch>[0]) => {
		h.db.database.prepare("update submission set owner_sub = 'sub-b' where id = ?").run(receipt.id)
		return batch(statements)
	}) as typeof db.batch
	const raced = await attach(h, "sub-a", [receipt])
	db.batch = batch
	expect(raced.body).toEqual({ attached: [], gone: [], conflict: [receipt.id] })
})

test("a receipt listed twice in one request is refused", async () => {
	const h = harness({ notify: false })
	const receipt = await createFeedback(h)
	const twice = await attach(h, "sub-a", [receipt, receipt])
	expect(twice.status).toBe(400)
})
