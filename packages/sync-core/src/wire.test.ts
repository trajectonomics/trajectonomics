import { describe, expect, test } from "bun:test"
import { buildLog, genesis } from "../scripts/vectors/log-builder"
import {
	toBase64url,
	validateLogAppend,
	validatePull,
	validatePullResponse,
	validatePush,
	WIRE_LIMITS,
} from "./index"

const blind = toBase64url(Uint8Array.from({ length: 16 }, (_, i) => i))
const signature = toBase64url(Uint8Array.from({ length: 64 }, (_, i) => i))
const ciphertext = toBase64url(Uint8Array.from({ length: 41 }, (_, i) => i))
const logHead = toBase64url(Uint8Array.from({ length: 32 }, (_, i) => i))
const change = { blind_id: blind, base_seq: 0, epoch: 1, log_head: logHead, ciphertext, signature }

describe("wire validators refuse what is not a message, and never throw", () => {
	test("a push, a pull and a log append must each be a JSON object", () => {
		expect(validatePush(null)).toEqual({ ok: false, code: "not-an-object", field: "push" })
		expect(validatePull("page")).toEqual({ ok: false, code: "not-an-object", field: "pull" })
		expect(validateLogAppend([])).toEqual({ ok: false, code: "not-an-object", field: "log" })
	})

	test("a change that is not an object, or lacks a field, is refused by name", () => {
		expect(validatePush({ changes: [null] })).toEqual({
			ok: false,
			code: "not-an-object",
			field: "change",
		})
		const short = Object.fromEntries(Object.entries(change).filter(([key]) => key !== "signature"))
		expect(validatePush({ changes: [short] })).toEqual({
			ok: false,
			code: "missing-field",
			field: "change",
		})
	})

	test("a push of one well-formed change is accepted and decoded to bytes", () => {
		const result = validatePush({ changes: [change] })
		expect(result.ok).toBe(true)
		if (result.ok) {
			expect(result.value.changes[0]?.blind_id).toEqual(
				Uint8Array.from({ length: 16 }, (_, i) => i),
			)
			expect(result.value.changes[0]?.cause).toBeUndefined()
		}
	})

	test("the limits are the ones ADR 0002 decision 5 sets", () => {
		expect(WIRE_LIMITS).toEqual({
			ciphertextMinBytes: 41,
			ciphertextBytes: 65536,
			pushChanges: 500,
			pushBytes: 4194304,
			pullPage: 1000,
			envelopesPerAppend: 2048,
		})
	})

	test("an envelope list that is not an array, or an envelope that is not an object, is refused", () => {
		const entry = buildLog([genesis("ana")])[0]
		expect(validateLogAppend({ entry, envelopes: "none" })).toEqual({
			ok: false,
			code: "bad-field",
			field: "envelopes",
		})
		expect(validateLogAppend({ entry, envelopes: [null] })).toEqual({
			ok: false,
			code: "not-an-object",
			field: "envelope",
		})
	})
})

describe("a parsed change keeps its log head and its cause, so a device can check its signature", () => {
	const headBytes = Uint8Array.from({ length: 32 }, (_, i) => i)

	for (const cause of [5, "restore"] as const) {
		test(`a push keeps cause ${cause}`, () => {
			const result = validatePush({ changes: [{ ...change, cause }] })
			expect(result.ok && result.value.changes[0]).toMatchObject({ cause, log_head: headBytes })
		})

		test(`a pulled change keeps cause ${cause}`, () => {
			const { base_seq: _, ...sent } = change
			const pulled = { ...sent, seq: 1, author: "acc-ana", cause }
			const result = validatePullResponse({ changes: [pulled], cursor: 1, more: false })
			expect(result.ok && result.value.changes[0]).toMatchObject({ cause, log_head: headBytes })
		})
	}
})
