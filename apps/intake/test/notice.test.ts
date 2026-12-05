import { expect, test } from "bun:test"
import { createFeedback, donationForm, donationMeta } from "./support/bodies"
import { type Harness, harness, TODAY } from "./support/env"
import { jsonRequest, multipartRequest, send } from "./support/request"
import { seedMany } from "./support/seed"

function notified(h: Harness, id: string): number {
	const row = h.db.database.prepare("select notified from submission where id = ?").get(id) as {
		notified: number
	}
	return row.notified
}

test("one notice goes out with replyTo, after the response, and sets notified", async () => {
	const h = harness()
	const answer = await send(
		h,
		jsonRequest("/v1/feedback", {
			app: "openjot",
			appVersion: "1.2.3",
			platform: "Android 14",
			lang: "en",
			message: "Unique message 98765",
			replyEmail: "person@example.test",
		}),
	)
	expect(answer.status).toBe(201)
	await h.context.flush()
	expect(h.notify.attempts).toBe(1)
	const mail = h.notify.sent[0]
	expect(mail?.from).toBe("intake@example.test")
	expect(mail?.to).toBe("owner@example.test")
	expect(mail?.replyTo).toBe("person@example.test")
	expect(mail?.subject).not.toContain("Unique message 98765")
	expect(mail?.text).toContain("Unique message 98765")
	expect(notified(h, answer.body["id"] as string)).toBe(1)
})

test("a failed send leaves notified at 0 and is never retried", async () => {
	const h = harness()
	h.notify.fail = true
	const receipt = await createFeedback(h)
	await h.context.flush()
	expect(h.notify.attempts).toBe(1)
	expect(notified(h, receipt.id)).toBe(0)
	await send(h, jsonRequest("/v1/receipts/status", { receipts: [receipt] }))
	await h.context.flush()
	expect(h.notify.attempts).toBe(1)
	expect(notified(h, receipt.id)).toBe(0)
})

test("no NOTIFY binding skips the send", async () => {
	const h = harness({ notify: false })
	const receipt = await createFeedback(h)
	await h.context.flush()
	expect(h.notify.attempts).toBe(0)
	expect(notified(h, receipt.id)).toBe(0)
})

test("no NOTIFY_TO secret skips the send", async () => {
	const h = harness({ notifyTo: null })
	const receipt = await createFeedback(h)
	await h.context.flush()
	expect(h.notify.attempts).toBe(0)
	expect(notified(h, receipt.id)).toBe(0)
})

test("50 notices already today skip the send", async () => {
	const h = harness()
	await seedMany(h.env.DB, 50, { kind: "feedback", createdOn: TODAY, notified: 1 })
	const receipt = await createFeedback(h)
	await h.context.flush()
	expect(h.notify.attempts).toBe(0)
	expect(notified(h, receipt.id)).toBe(0)
})

test("a donation never sends an email", async () => {
	const h = harness()
	const answer = await send(
		h,
		await multipartRequest("/v1/donations", donationForm(donationMeta())),
	)
	expect(answer.status).toBe(201)
	await h.context.flush()
	expect(h.notify.attempts).toBe(0)
})
