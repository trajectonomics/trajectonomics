import { expect, test } from "bun:test"
import { verifyStandardWebhook, type WebhookHeaders } from "./signature"

const NOW = 1_800_000_000_000
const TS = String(Math.floor(NOW / 1000))
const ID = "msg_1"
const BODY = '{"type":"subscription.active","data":{"id":"sub_1"}}'

/** The Standard Webhooks `v1,` signature of `text` under `key`. */
async function macOf(key: Uint8Array, text: string): Promise<string> {
	const cryptoKey = await crypto.subtle.importKey(
		"raw",
		key,
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	)
	const mac = await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(text))
	return Buffer.from(mac).toString("base64")
}

const headersFor = (signature: string, timestamp = TS): WebhookHeaders => ({
	id: ID,
	timestamp,
	signature,
})

const SECRET_BASE64 = Buffer.from("0123456789abcdef").toString("base64")
const SECRET = `whsec_${SECRET_BASE64}`
const SIGNED = `${ID}.${TS}.${BODY}`

test("a signature made with the base64 key form verifies", async () => {
	const key = Uint8Array.from(Buffer.from(SECRET_BASE64, "base64"))
	const signature = `v1,${await macOf(key, SIGNED)}`
	const ok = await verifyStandardWebhook({
		secret: SECRET,
		headers: headersFor(signature),
		body: BODY,
		now: NOW,
	})
	expect(ok).toBe(true)
})

test("a signature made with the whole secret as UTF-8 (an older secret) verifies too", async () => {
	const key = new TextEncoder().encode(SECRET)
	const signature = `v1,${await macOf(key, SIGNED)}`
	const ok = await verifyStandardWebhook({
		secret: SECRET,
		headers: headersFor(signature),
		body: BODY,
		now: NOW,
	})
	expect(ok).toBe(true)
})

test("a header with several signatures verifies when one of them does", async () => {
	const key = Uint8Array.from(Buffer.from(SECRET_BASE64, "base64"))
	const good = await macOf(key, SIGNED)
	const ok = await verifyStandardWebhook({
		secret: SECRET,
		headers: headersFor(`v1,bogus v1,${good}`),
		body: BODY,
		now: NOW,
	})
	expect(ok).toBe(true)
})

test("a tampered body, a wrong secret or a missing header is refused", async () => {
	const key = Uint8Array.from(Buffer.from(SECRET_BASE64, "base64"))
	const signature = `v1,${await macOf(key, SIGNED)}`
	const tampered = await verifyStandardWebhook({
		secret: SECRET,
		headers: headersFor(signature),
		body: BODY.replace("active", "revoked"),
		now: NOW,
	})
	expect(tampered).toBe(false)
	const wrongSecret = await verifyStandardWebhook({
		secret: "whsec_b3RoZXI=",
		headers: headersFor(signature),
		body: BODY,
		now: NOW,
	})
	expect(wrongSecret).toBe(false)
	const missing = await verifyStandardWebhook({
		secret: SECRET,
		headers: { id: ID, timestamp: TS, signature: null },
		body: BODY,
		now: NOW,
	})
	expect(missing).toBe(false)
})

test("a timestamp more than 5 minutes from now is refused, either way", async () => {
	const key = Uint8Array.from(Buffer.from(SECRET_BASE64, "base64"))
	const stale = String(Math.floor(NOW / 1000) - 301)
	const future = String(Math.floor(NOW / 1000) + 301)
	for (const timestamp of [stale, future]) {
		const signature = `v1,${await macOf(key, `${ID}.${timestamp}.${BODY}`)}`
		const ok = await verifyStandardWebhook({
			secret: SECRET,
			headers: headersFor(signature, timestamp),
			body: BODY,
			now: NOW,
		})
		expect(ok).toBe(false)
	}
	const inside = String(Math.floor(NOW / 1000) - 299)
	const signature = `v1,${await macOf(key, `${ID}.${inside}.${BODY}`)}`
	const ok = await verifyStandardWebhook({
		secret: SECRET,
		headers: headersFor(signature, inside),
		body: BODY,
		now: NOW,
	})
	expect(ok).toBe(true)
})
