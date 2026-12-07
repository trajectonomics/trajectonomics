import { describe, expect, test } from "bun:test"
import { codeOf, counter } from "../scripts/test-support"
import { FIX } from "../scripts/vectors/fixtures"
import { CAUSE, VALID } from "../scripts/vectors/log-defs-chains"
import { seedOf } from "../scripts/vectors/log-people"
import {
	checkDeletionNotice,
	concat,
	type DeletionNotice,
	deletionMessage,
	ed25519PublicKey,
	entryHash,
	fromHex,
	type LogEntry,
	signDeletionNotice,
	toHex,
	utf8,
	verifyDeletionNotice,
} from "./index"

const SPACE = fromHex(FIX.spaceId)
const OPTS = { spaceId: FIX.spaceId }
const headAt = (entries: readonly LogEntry[], n: number): Uint8Array =>
	entryHash(entries[n] as LogEntry)

/** The notice a key names signs over the head of `entries` at entry `n`. */
const noticeAt = (
	keyName: string,
	entries: readonly LogEntry[],
	n: number,
	spaceId: Uint8Array = SPACE,
): DeletionNotice =>
	signDeletionNotice({ spaceId, logHead: headAt(entries, n), ed25519Seed: seedOf(keyName) })

const OWNER_AT_HEAD = noticeAt("dee", VALID, 9)

const withoutKey = (notice: DeletionNotice, key: string): unknown =>
	Object.fromEntries(Object.entries(notice).filter(([name]) => name !== key))

describe("deletionMessage", () => {
	test("the signed bytes are the space delete label, the space id, then the log head", () => {
		const logHead = counter(32)
		expect(deletionMessage({ spaceId: SPACE, logHead })).toEqual(
			concat(utf8("trajectonomics sync v1 space delete"), SPACE, logHead),
		)
	})

	test("a space id that is not 16 bytes, or a head that is not 32, is invalid-input", () => {
		expect(codeOf(() => deletionMessage({ spaceId: counter(15), logHead: counter(32) }))).toBe(
			"invalid-input",
		)
		expect(codeOf(() => deletionMessage({ spaceId: SPACE, logHead: counter(31) }))).toBe(
			"invalid-input",
		)
	})
})

describe("signDeletionNotice and verifyDeletionNotice", () => {
	test("a notice signed by the owner's key verifies under that key", () => {
		expect(
			verifyDeletionNotice({
				notice: OWNER_AT_HEAD,
				publicKey: ed25519PublicKey(seedOf("dee")),
			}),
		).toBe(true)
	})

	test("another key, a tampered head, a tampered space and malformed hex give false", () => {
		const publicKey = ed25519PublicKey(seedOf("dee"))
		const refused = (notice: DeletionNotice, key: Uint8Array = publicKey): boolean =>
			verifyDeletionNotice({ notice, publicKey: key })
		expect(refused(OWNER_AT_HEAD, ed25519PublicKey(seedOf("bo")))).toBe(false)
		expect(refused({ ...OWNER_AT_HEAD, log_head: toHex(counter(32)) })).toBe(false)
		expect(refused({ ...OWNER_AT_HEAD, space_id: toHex(counter(16)) })).toBe(false)
		expect(refused({ ...OWNER_AT_HEAD, space_id: FIX.spaceId.toUpperCase() })).toBe(false)
		expect(refused({ ...OWNER_AT_HEAD, log_head: "00" })).toBe(false)
		expect(refused({ ...OWNER_AT_HEAD, signature: "zz".repeat(64) })).toBe(false)
		expect(refused(OWNER_AT_HEAD, counter(31))).toBe(false)
	})
})

describe("checkDeletionNotice", () => {
	test("the owner's notice at the last entry is ok, and the state is the one the log leaves", () => {
		const check = checkDeletionNotice(OWNER_AT_HEAD, VALID, OPTS)
		expect(check.ok).toBe(true)
		if (check.ok) {
			expect(check.state.owner).toBe("acc-dee")
			expect(check.state.n).toBe(9)
		}
	})

	test("a remembered head that the log holds leaves the notice standing", () => {
		const remembered = { n: 9, head: toHex(headAt(VALID, 9)) }
		expect(checkDeletionNotice(OWNER_AT_HEAD, VALID, { ...OPTS, remembered }).ok).toBe(true)
	})

	test("a notice over an earlier head is stale, whatever its signature", () => {
		const stale = noticeAt("ana2", VALID, 8)
		expect(checkDeletionNotice(stale, VALID, OPTS)).toEqual({ ok: false, problem: "stale-head" })
	})

	test("the old owner signs over the new head after the transfer: bad-signature", () => {
		const oldOwner = noticeAt("ana2", VALID, 9)
		expect(checkDeletionNotice(oldOwner, VALID, OPTS)).toEqual({
			ok: false,
			problem: "bad-signature",
		})
	})

	test("an admin who is not the owner signs at the head: bad-signature", () => {
		const admin = noticeAt("al", CAUSE, 13)
		expect(checkDeletionNotice(admin, CAUSE.slice(0, 14), OPTS)).toEqual({
			ok: false,
			problem: "bad-signature",
		})
	})

	test("a flipped signature bit is bad-signature", () => {
		const signature = fromHex(OWNER_AT_HEAD.signature)
		signature[0] = (signature[0] ?? 0) ^ 1
		const flipped = { ...OWNER_AT_HEAD, signature: toHex(signature) }
		expect(checkDeletionNotice(flipped, VALID, OPTS)).toEqual({
			ok: false,
			problem: "bad-signature",
		})
	})

	test("a notice for another space is wrong-space, before the log is read", () => {
		const other = noticeAt("dee", VALID, 9, counter(16))
		expect(checkDeletionNotice(other, VALID, OPTS)).toEqual({
			ok: false,
			problem: "wrong-space",
		})
	})

	test("a log that does not replay is log-invalid, whatever the notice says", () => {
		expect(checkDeletionNotice(OWNER_AT_HEAD, [], OPTS)).toEqual({
			ok: false,
			problem: "log-invalid",
			replay: "no-genesis",
		})
	})

	test("a remembered head the log does not hold is log-invalid, forked", () => {
		const truncated = VALID.slice(0, 5)
		const notice = noticeAt("ana", truncated, 4)
		const remembered = { n: 9, head: toHex(headAt(VALID, 9)) }
		expect(checkDeletionNotice(notice, truncated, { ...OPTS, remembered })).toEqual({
			ok: false,
			problem: "log-invalid",
			replay: "forked",
		})
	})

	test("after the owner's key change, only the owner's current key deletes", () => {
		const changed = VALID.slice(0, 9)
		expect(checkDeletionNotice(noticeAt("ana2", changed, 8), changed, OPTS).ok).toBe(true)
		expect(checkDeletionNotice(noticeAt("ana", changed, 8), changed, OPTS)).toEqual({
			ok: false,
			problem: "bad-signature",
		})
	})

	test("a remembered head before the last entry leaves the notice standing", () => {
		const remembered = { n: 5, head: toHex(headAt(VALID, 5)) }
		expect(checkDeletionNotice(OWNER_AT_HEAD, VALID, { ...OPTS, remembered }).ok).toBe(true)
	})

	test("a removed member's notice at the head is bad-signature", () => {
		expect(checkDeletionNotice(noticeAt("cam", VALID, 9), VALID, OPTS)).toEqual({
			ok: false,
			problem: "bad-signature",
		})
	})

	test("the space is compared before the log replays", () => {
		const other = noticeAt("dee", VALID, 9, counter(16))
		expect(checkDeletionNotice(other, [], OPTS)).toEqual({ ok: false, problem: "wrong-space" })
	})

	test("a log that fails to replay is reported before a head that does not match", () => {
		const truncated = VALID.slice(0, 5)
		const remembered = { n: 9, head: toHex(headAt(VALID, 9)) }
		expect(checkDeletionNotice(OWNER_AT_HEAD, truncated, { ...OPTS, remembered })).toEqual({
			ok: false,
			problem: "log-invalid",
			replay: "forked",
		})
	})

	test("entries that are not a list are log-invalid, never a throw", () => {
		for (const entries of [null, {}, 5, "abc"]) {
			expect(checkDeletionNotice(OWNER_AT_HEAD, entries as unknown as LogEntry[], OPTS)).toEqual({
				ok: false,
				problem: "log-invalid",
				replay: "bad-shape",
			})
		}
	})

	test("a notice that is not exactly three lowercase-hex fields is bad-notice, and garbage never throws", () => {
		const bad: unknown[] = [
			null,
			[],
			7,
			"notice",
			withoutKey(OWNER_AT_HEAD, "signature"),
			{ ...OWNER_AT_HEAD, extra: "x" },
			{ ...OWNER_AT_HEAD, space_id: FIX.spaceId.toUpperCase() },
			{ ...OWNER_AT_HEAD, log_head: "00" },
			{ ...OWNER_AT_HEAD, signature: 5 },
			{ ...OWNER_AT_HEAD, signature: OWNER_AT_HEAD.signature.toUpperCase() },
		]
		for (const notice of bad) {
			expect(checkDeletionNotice(notice, VALID, OPTS)).toEqual({
				ok: false,
				problem: "bad-notice",
			})
		}
	})
})
