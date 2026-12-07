import { describe, expect, test } from "bun:test"
import { buildLog, genesis } from "../scripts/vectors/log-builder"
import {
	toBase64url,
	validateLogAppend,
	validatePull,
	validatePullResponse,
	validatePush,
	type WireCode,
} from "./index"

const blind = toBase64url(Uint8Array.from({ length: 16 }, (_, i) => i))
const signature = toBase64url(Uint8Array.from({ length: 64 }, (_, i) => i))
const ciphertext = toBase64url(Uint8Array.from({ length: 41 }, (_, i) => i))
const logHead = toBase64url(Uint8Array.from({ length: 32 }, (_, i) => i))
const change = { blind_id: blind, base_seq: 0, epoch: 1, log_head: logHead, ciphertext, signature }
const pulled = {
	seq: 1,
	blind_id: blind,
	epoch: 1,
	author: "acc-ana",
	log_head: logHead,
	ciphertext,
	signature,
}
const page = (changes: unknown, more: unknown = false) => ({ changes, cursor: 9, more })

describe("a push is checked by its exact encoded length before it is decoded", () => {
	test("a 20 MB blind id is refused as bad-length, in under 50 ms", () => {
		const huge = "A".repeat(20 * 1024 * 1024)
		const started = performance.now()
		const result = validatePush({ changes: [{ ...change, blind_id: huge }] })
		const elapsed = performance.now() - started
		expect(result).toEqual({ ok: false, code: "bad-length", field: "blind_id" })
		expect(elapsed).toBeLessThan(50)
	})

	test("a signature of the wrong length, and a value that is not text, are refused by field", () => {
		expect(validatePush({ changes: [{ ...change, signature: "AA" }] })).toEqual({
			ok: false,
			code: "bad-length",
			field: "signature",
		})
		expect(validatePush({ changes: [{ ...change, blind_id: 7 }] })).toEqual({
			ok: false,
			code: "bad-field",
			field: "blind_id",
		})
		expect(validatePush({ changes: [{ ...change, ciphertext: 7 }] })).toEqual({
			ok: false,
			code: "bad-field",
			field: "ciphertext",
		})
	})

	test("a ciphertext of 40 bytes is too short, and one of 41 is the least that is valid", () => {
		const forty = toBase64url(Uint8Array.from({ length: 40 }, (_, i) => i))
		expect(validatePush({ changes: [{ ...change, ciphertext: forty }] })).toEqual({
			ok: false,
			code: "ciphertext-too-short",
			field: "ciphertext",
		})
		expect(validatePush({ changes: [change] }).ok).toBe(true)
	})

	test("an epoch above u32 is refused, and 2^32 - 1 is the largest accepted", () => {
		expect(validatePush({ changes: [{ ...change, epoch: 4294967296 }] })).toEqual({
			ok: false,
			code: "bad-integer",
			field: "epoch",
		})
		expect(validatePush({ changes: [{ ...change, epoch: 4294967295 }] }).ok).toBe(true)
	})

	test("a log append carries at most 2048 envelopes, refused before any is read", () => {
		const entry = buildLog([genesis("ana")])[0]
		expect(validateLogAppend({ entry, envelopes: new Array(2049).fill(null) })).toEqual({
			ok: false,
			code: "too-many-envelopes",
			field: "envelopes",
		})
	})
})

describe("a pull response is checked field by field, in ascending seq", () => {
	test("a page of one change, with the cursor at its seq, is valid", () => {
		const result = validatePullResponse(page([pulled], false))
		expect(result.ok).toBe(true)
		if (result.ok) expect(result.value.changes[0]?.blind_id.length).toBe(16)
	})

	test("the page must be an object with changes, cursor and more, and a list of changes", () => {
		expect(validatePullResponse(null)).toEqual({
			ok: false,
			code: "not-an-object",
			field: "pull-response",
		})
		expect(validatePullResponse({ changes: [], cursor: 0 })).toEqual({
			ok: false,
			code: "missing-field",
			field: "pull-response",
		})
		expect(validatePullResponse(page("none"))).toEqual({
			ok: false,
			code: "bad-field",
			field: "changes",
		})
	})

	test("each change is refused by the field that is wrong", () => {
		const cases: Array<[Record<string, unknown>, WireCode, string]> = [
			[{ ...pulled, seq: -1 }, "bad-integer", "seq"],
			[{ ...pulled, blind_id: "AA" }, "bad-length", "blind_id"],
			[{ ...pulled, epoch: -1 }, "bad-integer", "epoch"],
			[{ ...pulled, author: "" }, "bad-field", "author"],
			[{ ...pulled, author: "\ud800" }, "bad-field", "author"],
			[{ ...pulled, ciphertext: "AQ" }, "ciphertext-too-short", "ciphertext"],
			[{ ...pulled, signature: "AA" }, "bad-length", "signature"],
		]
		for (const [item, code, field] of cases) {
			expect(validatePullResponse(page([item]))).toEqual({ ok: false, code, field })
		}
		expect(validatePullResponse(page([{ ...pulled, mystery: 1 }]))).toEqual({
			ok: false,
			code: "unknown-field",
			field: "change",
		})
	})

	test("seq must rise along the page, and the cursor must reach the last seq", () => {
		expect(validatePullResponse(page([{ ...pulled, seq: 2 }, pulled]))).toEqual({
			ok: false,
			code: "out-of-order",
			field: "changes",
		})
		expect(
			validatePullResponse({ changes: [{ ...pulled, seq: 3 }], cursor: 2, more: false }),
		).toEqual({
			ok: false,
			code: "bad-integer",
			field: "cursor",
		})
		expect(validatePullResponse({ changes: [], cursor: "9", more: false })).toEqual({
			ok: false,
			code: "bad-integer",
			field: "cursor",
		})
	})

	test("more is a boolean, and a page holds at most the pull limit", () => {
		expect(validatePullResponse(page([], "no"))).toEqual({
			ok: false,
			code: "bad-field",
			field: "more",
		})
		expect(validatePullResponse(page(new Array(1001).fill(pulled)))).toEqual({
			ok: false,
			code: "too-many-changes",
			field: "changes",
		})
		expect(validatePull({ cursor: 0, limit: 1 }).ok).toBe(true)
	})
})
