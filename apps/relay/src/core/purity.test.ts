import { expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

/** The files that must stay pure: the core and the memory store, minus their tests and their test helpers. */
const files = [import.meta.dir, join(import.meta.dir, "..", "memory")]
	.flatMap((dir) => readdirSync(dir).map((name) => join(dir, name)))
	.filter((path) => path.endsWith(".ts") && !isTestOnly(path))

function isTestOnly(path: string): boolean {
	const name = path.split("/").at(-1) ?? ""
	return (
		name.endsWith(".test.ts") || name.startsWith("storage-contract") || name.startsWith("test-")
	)
}

const FORBIDDEN: ReadonlyArray<[string, RegExp]> = [
	["Date.now", /Date\.now/],
	["new Date(", /new Date\(/],
	["Math.random", /Math\.random/],
	["crypto.getRandomValues", /crypto\.getRandomValues/],
	["Bun.", /\bBun\./],
	["process.", /\bprocess\./],
	["fetch(", /\bfetch\(/],
	["a node: import", /from\s+["']node:/],
	["a bun: import", /from\s+["']bun:/],
]

test("the core and the memory store read no clock, no randomness, no I/O, and no runtime", () => {
	expect(files.length).toBeGreaterThan(30)
	const violations: string[] = []
	for (const file of files) {
		const text = readFileSync(file, "utf8")
		for (const [label, pattern] of FORBIDDEN) {
			if (pattern.test(text)) violations.push(`${file}: ${label}`)
		}
	}
	expect(violations).toEqual([])
})
