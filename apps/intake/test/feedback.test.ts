import { expect, test } from "bun:test"
import { sha256Hex } from "../src/store/hash"
import { feedbackBody } from "./support/bodies"
import { EXPIRES, harness, TODAY } from "./support/env"
import { bytesRequest, jsonRequest, send } from "./support/request"

test("a feedback answers 201 with a receipt and stores the secret's hash", async () => {
	const h = harness({ notify: false })
	const answer = await send(h, jsonRequest("/v1/feedback", feedbackBody()))
	expect(answer.status).toBe(201)
	const id = answer.body["id"] as string
	const secret = answer.body["secret"] as string
	expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/)
	expect(secret).toMatch(/^[A-Za-z0-9_-]{43}$/)
	expect(answer.body["kind"]).toBe("feedback")
	expect(answer.body["expiresOn"]).toBe(EXPIRES)
	const row = h.db.database.prepare("select * from submission where id = ?").get(id) as Record<
		string,
		unknown
	>
	expect(row["secret_hash"]).toBe(await sha256Hex(secret))
	expect(row["kind"]).toBe("feedback")
	expect(row["created_on"]).toBe(TODAY)
	expect(row["expires_on"]).toBe(EXPIRES)
	expect(row["message"]).toBe("Synthetic feedback")
	expect(row["read"]).toBe(0)
	expect(row["notified"]).toBe(0)
})

test("the stored dates are UTC dates, never a time of day", async () => {
	const h = harness({ notify: false })
	const answer = await send(h, jsonRequest("/v1/feedback", feedbackBody()))
	const row = h.db.database
		.prepare("select created_on, expires_on from submission where id = ?")
		.get(answer.body["id"] as string) as Record<string, unknown>
	expect(row["created_on"]).toMatch(/^\d{4}-\d{2}-\d{2}$/)
	expect(row["expires_on"]).toMatch(/^\d{4}-\d{2}-\d{2}$/)
	expect(JSON.stringify(row)).not.toContain("T")
})

test("the message is trimmed before it is stored", async () => {
	const h = harness({ notify: false })
	const answer = await send(
		h,
		jsonRequest("/v1/feedback", feedbackBody({ message: "  Synthetic hello  " })),
	)
	expect(answer.status).toBe(201)
	const row = h.db.database
		.prepare("select message from submission where id = ?")
		.get(answer.body["id"] as string) as { message: string }
	expect(row["message"]).toBe("Synthetic hello")
})

test("a missing or malformed X-Intake-Client is 400", async () => {
	const h = harness({ notify: false })
	const noHeader = await send(h, jsonRequest("/v1/feedback", feedbackBody(), { omitClient: true }))
	expect(noHeader.status).toBe(400)
	expect(noHeader.body).toEqual({ error: "missing_client_header" })
	const malformed = await send(
		h,
		jsonRequest("/v1/feedback", feedbackBody(), { headers: { "x-intake-client": "browser/1.0" } }),
	)
	expect(malformed.status).toBe(400)
	expect(malformed.body).toEqual({ error: "missing_client_header" })
})

test("an Origin header is refused with 403", async () => {
	const answer = await send(
		harness({ notify: false }),
		jsonRequest("/v1/feedback", feedbackBody(), { headers: { origin: "https://example.test" } }),
	)
	expect(answer.status).toBe(403)
	expect(answer.body).toEqual({ error: "origin_refused" })
})

test("an unknown field is refused with 400 unknown_field", async () => {
	const answer = await send(
		harness({ notify: false }),
		jsonRequest("/v1/feedback", feedbackBody({ extra: "no" })),
	)
	expect(answer.status).toBe(400)
	expect(answer.body).toEqual({ error: "unknown_field" })
})

test("a body with no Content-Length is 411", async () => {
	const answer = await send(
		harness({ notify: false }),
		jsonRequest("/v1/feedback", feedbackBody(), { omitLength: true }),
	)
	expect(answer.status).toBe(411)
	expect(answer.body).toEqual({ error: "length_required" })
})

test("a 9 KiB feedback is 413 before its body is read", async () => {
	const answer = await send(
		harness({ notify: false }),
		bytesRequest("/v1/feedback", new Uint8Array(9 * 1024), "application/json"),
	)
	expect(answer.status).toBe(413)
	expect(answer.body).toEqual({ error: "too_large" })
})

test("a reply email holding CRLF, a bracket, a comma or a quote is refused", async () => {
	for (const replyEmail of [
		"person@example.test\r\nBcc: other@example.test",
		"per<son@example.test",
		"per,son@example.test",
		'per"son@example.test',
	]) {
		const answer = await send(
			harness({ notify: false }),
			jsonRequest("/v1/feedback", feedbackBody({ replyEmail })),
		)
		expect(answer.status).toBe(400)
		expect(answer.body).toEqual({ error: "invalid_reply_email" })
	}
})

test("a control character in the message is refused", async () => {
	const answer = await send(
		harness({ notify: false }),
		jsonRequest("/v1/feedback", feedbackBody({ message: "hello\u0000world" })),
	)
	expect(answer.status).toBe(400)
	expect(answer.body).toEqual({ error: "invalid_message" })
})

test("a non-object or malformed JSON body is 400", async () => {
	const h = harness({ notify: false })
	const array = await send(h, jsonRequest("/v1/feedback", [feedbackBody()]))
	expect(array.status).toBe(400)
	expect(array.body).toEqual({ error: "invalid_request" })
	const broken = await send(
		h,
		bytesRequest("/v1/feedback", new TextEncoder().encode("{"), "application/json"),
	)
	expect(broken.status).toBe(400)
	expect(broken.body).toEqual({ error: "invalid_json" })
})

test("an optional field may be left out or sent as null", async () => {
	const h = harness({ notify: false })
	const withNulls = await send(
		h,
		jsonRequest("/v1/feedback", { ...feedbackBody(), platform: null, replyEmail: null }),
	)
	expect(withNulls.status).toBe(201)
	const { platform: _platform, replyEmail: _replyEmail, ...rest } = feedbackBody()
	const leftOut = await send(h, jsonRequest("/v1/feedback", rest))
	expect(leftOut.status).toBe(201)
})
