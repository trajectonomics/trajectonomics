import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { unmaskedRun } from "../src/core/digits"

type Case = { text: string; ok: boolean }

const cases = JSON.parse(
	readFileSync(join(import.meta.dir, "fixtures/digit-guard-cases.json"), "utf8"),
) as Case[]

test("the guard matches the shared masker table", () => {
	for (const item of cases) {
		expect({ text: item.text, refused: unmaskedRun(item.text) !== null }).toEqual({
			text: item.text,
			refused: !item.ok,
		})
	}
})

test("an exempt amount, time or date never joins its neighbours", () => {
	expect(unmaskedRun("14:22 1,234.00 5678")).toBeNull()
	expect(unmaskedRun("2026-12-03 5678")).toBeNull()
})

test("a run joined by a hyphen, dot, slash or plus holds its digits together", () => {
	expect(unmaskedRun("1234-5678")).not.toBeNull()
	expect(unmaskedRun("1234.5678")).not.toBeNull()
	expect(unmaskedRun("1234/5678")).not.toBeNull()
	expect(unmaskedRun("1234+5678")).not.toBeNull()
})

test("any whitespace joins numeric tokens; a word or an exempt token ends the run", () => {
	expect(unmaskedRun("081  234  5678")).not.toBeNull()
	expect(unmaskedRun("081 234 5678")).not.toBeNull()
	expect(unmaskedRun("03 ธ.ค. 2569")).toBeNull()
	expect(unmaskedRun("Ref 1234 ••• 5678")).toBeNull()
	expect(unmaskedRun("1234 14:22 5678")).toBeNull()
})

test("four digits or fewer are kept", () => {
	expect(unmaskedRun("1234")).toBeNull()
	expect(unmaskedRun("•••-•••-5678")).toBeNull()
})
