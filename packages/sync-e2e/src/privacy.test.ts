import { afterAll, describe, expect, test } from "bun:test"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { amountNeedles, filesUnder, findLeaks } from "./privacy"
import { makeTempDir, removeTempDirs } from "./temp"

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)

afterAll(() => removeTempDirs())

describe("the privacy search", () => {
	test("finds a needle in the bytes, and names the haystack by its label", () => {
		const leaks = findLeaks(
			[{ label: "memo #1", text: "lunch 42 TAG", kind: "data" }],
			[
				{ label: "relay logs", bytes: bytes("a note: lunch 42 TAG, then") },
				{ label: "phone a stderr", bytes: bytes("nothing to see") },
			],
		)
		expect(leaks).toEqual([{ needle: "memo #1", haystack: "relay logs" }])
	})

	test("reads a file at any depth under a directory, with its path as the label", () => {
		const dir = makeTempDir("privacy")
		mkdirSync(join(dir, "a", "b"), { recursive: true })
		writeFileSync(join(dir, "top.txt"), "plain")
		writeFileSync(join(dir, "a", "b", "deep.bin"), "hidden 987654321 here")
		const haystacks = filesUnder(dir, "relay storage: ")
		expect(haystacks.map((haystack) => haystack.label).sort()).toEqual([
			"relay storage: a/b/deep.bin",
			"relay storage: top.txt",
		])
		expect(findLeaks([{ label: "amount", text: "987654321", kind: "data" }], haystacks)).toEqual([
			{ needle: "amount", haystack: "relay storage: a/b/deep.bin" },
		])
	})

	test("a nine-digit amount is searched as decimal, with commas, and in minor units", () => {
		expect(amountNeedles(123456789, "amount #1").map((needle) => needle.text)).toEqual([
			"1234567.89",
			"1,234,567.89",
			"123456789",
		])
	})

	test("an amount whose cents end in zero is also searched as a JSON number would print it", () => {
		expect(amountNeedles(123456750, "amount #4").map((needle) => needle.text)).toContain(
			"1234567.5",
		)
		expect(amountNeedles(123456700, "amount #5").map((needle) => needle.text)).not.toContain(
			"1234567",
		)
	})

	test("a short amount has no minor-unit needle, since its digits could match by chance", () => {
		expect(amountNeedles(12345, "amount #2").map((needle) => needle.text)).toEqual(["123.45"])
	})

	test("clean data gives no hit", () => {
		const leaks = findLeaks(
			[{ label: "secret", text: "not-in-here-7Q", kind: "secret" }],
			[{ label: "ciphertext", bytes: bytes("c0ffee00 base64: AAAA") }],
		)
		expect(leaks).toEqual([])
	})

	test("a haystack's skips excuse the needles they name, and no others", () => {
		const memo = { label: "memo #1", text: "lunch 42 TAG", kind: "data" as const }
		const password = { label: "sync password", text: "lunch 42 TAG", kind: "secret" as const }
		const ledger = {
			label: "cli c trajhome traj.db",
			bytes: bytes("lunch 42 TAG"),
			skips: (needle: typeof memo | typeof password) => needle.kind === "data",
		}
		expect(findLeaks([memo], [ledger])).toEqual([])
		expect(findLeaks([password], [ledger])).toEqual([
			{ needle: "sync password", haystack: "cli c trajhome traj.db" },
		])
	})

	test("refuses an empty needle, which would match everywhere, and a fractional amount", () => {
		expect(() => findLeaks([{ label: "empty", text: "", kind: "data" }], [])).toThrow()
		expect(() => amountNeedles(1.5, "amount #3")).toThrow()
	})
})
