import { expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"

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

/** The only imports a pure file may make: its own modules, and sync-core. `bun:test` is for test files, which this test skips. */
const ALLOWED_IMPORT = /^(\.\.?\/|@trajectonomics\/sync-core$)/

const FORBIDDEN: ReadonlyArray<[string, RegExp]> = [
	["Date.now", /Date\.now/],
	["Date(", /\bDate\(/],
	["Math.random", /Math\.random/],
	["crypto.", /\bcrypto\./],
	["globalThis.crypto", /globalThis\.crypto\b/],
	["performance.", /\bperformance\./],
	["setTimeout", /\bsetTimeout\b/],
	["setInterval", /\bsetInterval\b/],
	["Bun.", /\bBun\./],
	["process.", /\bprocess\./],
	["fetch(", /\bfetch\(/],
]

/** The module names a file imports, through `import`, `export ... from`, `import()` or `require()`. */
function importsOf(text: string): string[] {
	const pattern = /(?:\bfrom|\bimport|\brequire)\s*\(?\s*["']([^"']+)["']/g
	return [...text.matchAll(pattern)].map((match) => match[1] ?? "")
}

const PURE_DIRS = [import.meta.dir, join(import.meta.dir, "..", "memory")].map((dir) =>
	resolve(dir),
)

/** A relative import must land in the core or the memory store, never in an adapter such as `../bun/`. */
function staysInside(file: string, specifier: string): boolean {
	if (!specifier.startsWith(".")) return true
	const target = resolve(dirname(file), specifier)
	return PURE_DIRS.some((dir) => target === dir || target.startsWith(`${dir}/`))
}

/** Each import the file makes that is not allowed, and each forbidden global it names. */
function violationsIn(file: string): string[] {
	const text = readFileSync(file, "utf8")
	const badImports = importsOf(text)
		.filter((specifier) => !ALLOWED_IMPORT.test(specifier) || !staysInside(file, specifier))
		.map((specifier) => `${file}: import ${specifier}`)
	const badGlobals = FORBIDDEN.filter(([, pattern]) => pattern.test(text)).map(
		([label]) => `${file}: ${label}`,
	)
	return [...badImports, ...badGlobals]
}

test("the core and the memory store import only their own modules and sync-core, and read no clock, no randomness, no I/O, and no runtime", () => {
	expect(files.length).toBeGreaterThan(30)
	expect(files.flatMap(violationsIn)).toEqual([])
})

/** The SQL stores, the Durable Object SQL and the shared web code run on either runtime, so they import no runtime module. */
const SQL_FILES = ["sql", "cloudflare", "web"]
	.map((dir) => join(import.meta.dir, "..", dir))
	.flatMap((dir) => readdirSync(dir).map((name) => join(dir, name)))
	.filter((path) => path.endsWith(".ts") && !isTestOnly(path))

test("the SQL stores, the Durable Object SQL and the shared web code import no bun: or node: module and read no Bun or process global", () => {
	expect(SQL_FILES.length).toBeGreaterThan(5)
	const violations = SQL_FILES.flatMap((file) => {
		const text = readFileSync(file, "utf8")
		const runtimeImports = importsOf(text)
			.filter((specifier) => /^(bun:|node:)/.test(specifier))
			.map((specifier) => `${file}: import ${specifier}`)
		const runtimeGlobals = [/\bBun\./, /\bprocess\./]
			.filter((pattern) => pattern.test(text))
			.map((pattern) => `${file}: ${pattern.source}`)
		return [...runtimeImports, ...runtimeGlobals]
	})
	expect(violations).toEqual([])
})
