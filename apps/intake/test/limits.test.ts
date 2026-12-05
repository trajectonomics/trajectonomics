import { expect, test } from "bun:test"
import { donationForm, donationMeta, feedbackBody } from "./support/bodies"
import { harness } from "./support/env"
import { jsonRequest, multipartRequest, send } from "./support/request"
import { seedMany } from "./support/seed"

test("a false submit rate limit answer is 429 rate_limited", async () => {
	const h = harness({ notify: false })
	h.submitLimit.success = false
	const answer = await send(h, jsonRequest("/v1/feedback", {}))
	expect(answer.status).toBe(429)
	expect(answer.body).toEqual({ error: "rate_limited" })
	expect(h.submitLimit.calls).toHaveLength(1)
})

test("a false receipt rate limit answer is 429 rate_limited", async () => {
	const h = harness({ notify: false })
	h.receiptLimit.success = false
	const answer = await send(h, jsonRequest("/v1/receipts/status", { receipts: [] }))
	expect(answer.status).toBe(429)
	expect(answer.body).toEqual({ error: "rate_limited" })
})

test("300 feedbacks already today make the next send 503 with retry-after", async () => {
	const h = harness({ notify: false })
	await seedMany(h.env.DB, 300, { kind: "feedback" })
	const answer = await send(h, jsonRequest("/v1/feedback", feedbackBody()))
	expect(answer.status).toBe(503)
	expect(answer.body).toEqual({ error: "daily_cap" })
	expect(answer.response.headers.get("retry-after")).toBe("3600")
})

test("500 donations already today make the next donation 503", async () => {
	const h = harness({ notify: false })
	await seedMany(h.env.DB, 500, { kind: "donation" })
	const answer = await send(
		h,
		await multipartRequest("/v1/donations", donationForm(donationMeta())),
	)
	expect(answer.status).toBe(503)
	expect(answer.body).toEqual({ error: "daily_cap" })
	expect(answer.response.headers.get("retry-after")).toBe("3600")
})

test("200 donations with an image today block another image but not another text donation", async () => {
	const h = harness({ notify: false })
	await seedMany(h.env.DB, 200, { kind: "donation" }, (index) => ({
		imageKey: `donation/cap-${index}.jpg`,
	}))
	const text = await send(h, await multipartRequest("/v1/donations", donationForm(donationMeta())))
	expect(text.status).toBe(201)
	const image = await send(
		h,
		await multipartRequest(
			"/v1/donations",
			donationForm(donationMeta(), {
				bytes: new Uint8Array([0xff, 0xd8, 0xff]),
				type: "image/jpeg",
			}),
		),
	)
	expect(image.status).toBe(503)
	expect(image.body).toEqual({ error: "daily_cap" })
})

test("the rate limit runs after the checks and before the body is parsed", async () => {
	const h = harness({ notify: false })
	h.submitLimit.success = false
	const answer = await send(h, jsonRequest("/v1/feedback", { not: "a feedback" }))
	expect(answer.status).toBe(429)
	expect(answer.body).toEqual({ error: "rate_limited" })
})
