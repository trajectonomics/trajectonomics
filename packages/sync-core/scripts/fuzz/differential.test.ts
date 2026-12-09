import { describe, expect, test } from "bun:test"
import { canon } from "./canon"
import { oracleBinOf } from "./differential"
import { isJsonValue, rustAnswerOf, unmirroredOf } from "./differential-answers"
import { linesOf } from "./differential-lines"
import { reproduceOf } from "./differential-report"

const encode = (text: string): Uint8Array => new TextEncoder().encode(text)

function streamOf(...chunks: Uint8Array[]): ReadableStream<Uint8Array> {
	return new ReadableStream<Uint8Array>({
		start(controller) {
			for (const chunk of chunks) controller.enqueue(chunk)
			controller.close()
		},
	})
}

describe("the oracle's line protocol", () => {
	test("a line is complete at its newline, even when it arrives in pieces", async () => {
		const lines = linesOf(streamOf(encode('{"a":1}\n{"b"'), encode(":2}\nlast")))
		expect(await lines.next()).toBe('{"a":1}')
		expect(await lines.next()).toBe('{"b":2}')
		expect(await lines.next()).toBe("last")
		expect(await lines.next()).toBeUndefined()
		lines.close()
	})

	test("a multi-byte character split between chunks is read whole", async () => {
		const bytes = encode('"é"\n')
		const lines = linesOf(streamOf(bytes.slice(0, 2), bytes.slice(2)))
		expect(await lines.next()).toBe('"é"')
		lines.close()
	})
})

describe("the answers the differential compares", () => {
	test("a mutant is a JSON value unless it holds a non-finite number or an undefined array element", () => {
		expect(isJsonValue({ a: [1, "x", null, { b: undefined }] })).toBe(true)
		expect(isJsonValue({ a: [1, Number.NaN] })).toBe(false)
		expect(isJsonValue([Number.POSITIVE_INFINITY])).toBe(false)
		expect(isJsonValue([undefined])).toBe(false)
	})

	test("a reply that says the oracle does not mirror its op is not an answer", () => {
		expect(unmirroredOf({ kind: "line", text: '{"unmirrored":"share-record"}' })).toBe(
			"share-record",
		)
		expect(unmirroredOf({ kind: "line", text: '{"error":"invalid-input"}' })).toBeUndefined()
		expect(unmirroredOf({ kind: "line", text: "not json" })).toBeUndefined()
		expect(unmirroredOf({ kind: "timeout" })).toBeUndefined()
	})

	test("a Rust answer is compared in canon form, and a timeout or an exit is named", () => {
		expect(rustAnswerOf({ kind: "line", text: '{"b":1,"a":[true]}' })).toBe(
			canon({ b: 1, a: [true] }),
		)
		expect(rustAnswerOf({ kind: "timeout" })).toBe("timeout")
		expect(rustAnswerOf({ kind: "exited" })).toBe("exited")
	})
})

describe("the differential's configuration and reproduction", () => {
	test("SYNC_ORACLE_BIN must name an existing file", () => {
		expect(() => oracleBinOf({})).toThrow("SYNC_ORACLE_BIN must name the sync-oracle binary")
		expect(() => oracleBinOf({ SYNC_ORACLE_BIN: "/nonexistent/sync-oracle" })).toThrow(
			"names no file",
		)
		expect(oracleBinOf({ SYNC_ORACLE_BIN: import.meta.path })).toBe(import.meta.path)
	})

	test("a difference's reproduce line reruns that one mutant against the same oracle", () => {
		const site = {
			target: "signature",
			caseName: "c1",
			index: 4,
			seed: "s 1",
			bin: "/o/sync-oracle",
		}
		expect(reproduceOf({ ...site, argon2: false })).toBe(
			"SYNC_FUZZ_SEED='s 1' SYNC_FUZZ_ONLY='signature/c1/4' SYNC_ORACLE_BIN='/o/sync-oracle' bun run differential",
		)
		expect(reproduceOf({ ...site, argon2: true })).toStartWith(
			"SYNC_FUZZ_ARGON2=1 SYNC_FUZZ_SEED='s 1' ",
		)
	})
})
