import { describe, expect, test } from "bun:test"
import { counter } from "../scripts/test-support"
import { seedOf } from "../scripts/vectors/log-people"
import { type DeletionNotice, signDeletionNotice, validateDeletion } from "./index"

const notice: DeletionNotice = signDeletionNotice({
	spaceId: counter(16),
	logHead: counter(32),
	ed25519Seed: seedOf("dee"),
})

const withoutKey = (value: Record<string, unknown>, key: string): Record<string, unknown> =>
	Object.fromEntries(Object.entries(value).filter(([name]) => name !== key))

describe("validateDeletion refuses what is not a DELETE body, and never throws", () => {
	test("a body with a well-formed notice is accepted and decoded", () => {
		expect(validateDeletion({ notice })).toEqual({ ok: true, value: { notice } })
	})

	test("a body that is not an object, lacks its notice, or adds a field is refused by name", () => {
		expect(validateDeletion(null)).toEqual({ ok: false, code: "not-an-object", field: "deletion" })
		expect(validateDeletion({})).toEqual({ ok: false, code: "missing-field", field: "deletion" })
		expect(validateDeletion({ notice, extra: 1 })).toEqual({
			ok: false,
			code: "unknown-field",
			field: "deletion",
		})
	})

	test("a notice that is not an object, lacks a field, or adds one is refused by name", () => {
		expect(validateDeletion({ notice: "x" })).toEqual({
			ok: false,
			code: "not-an-object",
			field: "notice",
		})
		expect(validateDeletion({ notice: withoutKey({ ...notice }, "signature") })).toEqual({
			ok: false,
			code: "missing-field",
			field: "notice",
		})
		expect(validateDeletion({ notice: { ...notice, extra: "x" } })).toEqual({
			ok: false,
			code: "unknown-field",
			field: "notice",
		})
	})

	test("a field that is not a string is bad-field, one of the wrong length is bad-length", () => {
		expect(validateDeletion({ notice: { ...notice, space_id: 5 } })).toEqual({
			ok: false,
			code: "bad-field",
			field: "space_id",
		})
		expect(validateDeletion({ notice: { ...notice, log_head: notice.log_head.slice(2) } })).toEqual(
			{ ok: false, code: "bad-length", field: "log_head" },
		)
		expect(validateDeletion({ notice: { ...notice, signature: "ab" } })).toEqual({
			ok: false,
			code: "bad-length",
			field: "signature",
		})
	})

	test("a field of the right length that is not lowercase hex is bad-encoding", () => {
		expect(
			validateDeletion({ notice: { ...notice, space_id: notice.space_id.toUpperCase() } }),
		).toEqual({ ok: false, code: "bad-encoding", field: "space_id" })
		expect(validateDeletion({ notice: { ...notice, signature: "zz".repeat(64) } })).toEqual({
			ok: false,
			code: "bad-encoding",
			field: "signature",
		})
	})
})
