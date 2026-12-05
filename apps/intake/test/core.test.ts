import { expect, test } from "bun:test"
import { sniffImageType } from "../src/core/image"
import { base64url, receiptId, receiptSecret } from "../src/core/receipt"
import { expiresOn, isExpired, utcDate } from "../src/core/retention"

test("expiresOn is createdOn plus 179 UTC days", () => {
	expect(expiresOn("2026-12-03")).toBe("2027-05-31")
	expect(expiresOn("2027-01-01")).toBe("2027-06-29")
	expect(expiresOn("2026-02-28")).toBe("2026-08-26")
	expect(expiresOn("2028-02-29")).toBe("2028-08-26")
})

test("a row is expired on its expiry date and the day after", () => {
	expect(isExpired("2026-12-03", "2026-12-03")).toBe(true)
	expect(isExpired("2026-12-02", "2026-12-03")).toBe(true)
	expect(isExpired("2026-12-04", "2026-12-03")).toBe(false)
})

test("utcDate reads the UTC date of an instant, never the local one", () => {
	expect(utcDate(Date.UTC(2026, 11, 3, 0, 0, 0))).toBe("2026-12-03")
	expect(utcDate(Date.UTC(2026, 11, 3, 23, 59, 59))).toBe("2026-12-03")
	expect(utcDate(Date.UTC(2027, 0, 1, 0, 0, 0))).toBe("2027-01-01")
})

test("a receipt id is 22 base64url characters and a secret is 43", () => {
	const id = receiptId(new Uint8Array(16).fill(255))
	const secret = receiptSecret(new Uint8Array(32).fill(7))
	expect(id).toHaveLength(22)
	expect(secret).toHaveLength(43)
	expect(/^[A-Za-z0-9_-]{22}$/.test(id)).toBe(true)
	expect(/^[A-Za-z0-9_-]{43}$/.test(secret)).toBe(true)
	expect(base64url(new Uint8Array([0, 0, 0]))).toBe("AAAA")
})

test("the image sniffer accepts JPEG and WebP only", () => {
	const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00])
	const webp = new TextEncoder().encode("RIFF\u0000\u0000\u0000\u0000WEBPdata")
	const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
	expect(sniffImageType(jpeg)).toBe("image/jpeg")
	expect(sniffImageType(webp)).toBe("image/webp")
	expect(sniffImageType(png)).toBeNull()
	expect(sniffImageType(new Uint8Array([0xff]))).toBeNull()
})
