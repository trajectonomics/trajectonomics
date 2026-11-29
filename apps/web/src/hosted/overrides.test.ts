import { describe, expect, test } from "bun:test"
import { existsSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"
import { fetchDemoFile } from "../client/browser"
import { STALE_PLAN } from "../client/edit.svelte"
import * as guard from "../lib/edit/guard"
import { DEMO_PNL_FILE, DEMO_PNL_ROOT } from "../lib/snapshot/pnl-month"
import { STALE_PLAN as hostedStale } from "./edit-session.svelte"
import { HOSTED_BASE, OVERRIDES } from "./overrides"

// The hosted build swaps a closed list of modules for twins, and the twins are the only difference between its
// sources and the loopback build's (web ADR 0028). These tests pin the list, and pin that the hosted build has no
// way to send a request that carries a figure: every file that can is on the list.
const SRC = join(import.meta.dir, "..")
const files = (pattern: string): string[] =>
	[...new Bun.Glob(pattern).scanSync({ cwd: SRC })]
		.filter((file) => !/\.test(-support)?\.ts$/.test(file) && !file.startsWith("hosted/"))
		.sort()
/** A file's code: its comments (which may name a path in prose) are left out. */
const read = (file: string): string =>
	readFileSync(join(SRC, file), "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "")

/** Network and storage-of-requests calls: any file that holds one is a way for a figure to leave the page. */
const NETWORK = /\b(fetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource)/
/** The names of the loopback server's write path: every `*_PATH` string `lib/edit/guard.ts` exports, and its token header. A path added there is on the list without an edit here. */
const WRITE_PATH_NAMES: readonly string[] = [
	...Object.entries(guard)
		.filter(([name, value]) => name.endsWith("_PATH") && typeof value === "string")
		.map(([name]) => name),
	"EDIT_TOKEN_HEADER",
]
const WRITE_PATH = new RegExp(`\\b(${WRITE_PATH_NAMES.join("|")})\\b`)

describe("the closed list of hosted twins", () => {
	test("names a file under src/ and a twin in src/hosted/ for every entry", () => {
		for (const [original, twin] of Object.entries(OVERRIDES)) {
			expect(existsSync(join(SRC, original)), original).toBe(true)
			expect(existsSync(join(SRC, "hosted", twin)), twin).toBe(true)
		}
		expect(new Set(Object.values(OVERRIDES)).size).toBe(Object.keys(OVERRIDES).length)
	})

	test("has a twin for every file that calls the network, except the one that reads the Demo snapshot", () => {
		const callers = files("**/*.{ts,svelte}").filter((file) => NETWORK.test(read(file)))
		expect(callers.filter((file) => OVERRIDES[file] === undefined)).toEqual(["client/browser.ts"])
	})

	test("lists every write path name of the guard, `EDIT_PATH` among them", () => {
		expect(WRITE_PATH_NAMES).toEqual(
			expect.arrayContaining([
				"EDIT_PATH",
				"EDIT_SESSION_PATH",
				"REREAD_PATH",
				"WHAT_IF_PATH",
				"EDIT_TOKEN_HEADER",
			]),
		)
	})

	test("keeps the Demo snapshot GET and the Demo breakdown GET in the one file that calls the network", () => {
		const calls = read("client/browser.ts").match(new RegExp(NETWORK.source, "g"))
		expect(calls).toEqual(["fetch(", "fetch("])
	})

	test("gets a Demo breakdown file under the base only, never another address", async () => {
		const realFetch = globalThis.fetch
		const origin = "http://127.0.0.1"
		Object.defineProperty(globalThis, "location", {
			value: { href: `${origin}${HOSTED_BASE}/`, origin },
			configurable: true,
			writable: true,
		})
		const paths: string[] = []
		globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
			paths.push((url as URL).pathname)
			expect(init?.method).toBe("GET")
			expect(init?.cache).toBe("no-store")
			expect(init?.redirect).toBe("error")
			return new Response("{}")
		}) as unknown as typeof fetch
		try {
			await fetchDemoFile(HOSTED_BASE, "base/1/2030.json")
			expect(paths).toEqual([`${HOSTED_BASE}/demo/breakdown/base/1/2030.json`])
			await fetchDemoFile(HOSTED_BASE, "2025-06.json", DEMO_PNL_ROOT, DEMO_PNL_FILE)
			expect(paths.at(-1)).toBe(`${HOSTED_BASE}/demo/pnl/2025-06.json`)
			await expect(
				fetchDemoFile(HOSTED_BASE, "../2025-06.json", DEMO_PNL_ROOT, DEMO_PNL_FILE),
			).rejects.toThrow("Not a Demo file")
			await expect(fetchDemoFile(HOSTED_BASE, "../../reread")).rejects.toThrow("Not a Demo file")
			await expect(fetchDemoFile(HOSTED_BASE, "//example.com/x")).rejects.toThrow("Not a Demo file")
			await expect(fetchDemoFile(HOSTED_BASE, "base/1/2030.json?x")).rejects.toThrow(
				"Not a Demo file",
			)
			await expect(fetchDemoFile(HOSTED_BASE, "a\\b/1/2030.json")).rejects.toThrow(
				"Not a Demo file",
			)
			await expect(fetchDemoFile("//evil.com", "base/1/2030.json")).rejects.toThrow(
				"Not a Demo file",
			)
			expect(paths).toHaveLength(2)
		} finally {
			globalThis.fetch = realFetch
			delete (globalThis as { location?: Location }).location
		}
	})

	test("has a twin for every file that names the loopback server's write path", () => {
		const naming = files("**/*.{ts,svelte}")
			.filter((file) => WRITE_PATH.test(read(file)))
			.filter((file) => file !== "lib/edit/guard.ts" && !file.startsWith("lib/serve/"))
		expect(naming.filter((file) => OVERRIDES[file] === undefined)).toEqual([])
	})

	test("holds no network call and no write path name in any twin, in the fence or in the notice", () => {
		const own = [
			...[...new Bun.Glob("hosted/*.{ts,svelte}").scanSync({ cwd: SRC })].filter(
				(f) => !f.endsWith(".test.ts"),
			),
			"client/hosted-fence.ts",
			...[...new Bun.Glob("components/hosted/*").scanSync({ cwd: SRC })],
		]
		expect(own.length).toBeGreaterThan(10)
		for (const file of own) {
			expect(NETWORK.test(read(file)), `${file} calls the network`).toBe(false)
			expect(WRITE_PATH.test(read(file)), `${file} names the write path`).toBe(false)
		}
	})

	test("keeps the sentence of a plan that moved on the same as the loopback session's", () => {
		expect(hostedStale).toBe(STALE_PLAN)
	})

	test("exports from each twin every name its original exports", async () => {
		for (const [original, twin] of Object.entries(OVERRIDES)) {
			if (original.endsWith(".svelte")) continue
			const loopback = await import(join(SRC, original))
			const hosted = await import(join(SRC, "hosted", twin))
			const missing = Object.keys(loopback).filter((name) => !(name in hosted))
			expect(missing, `${relative(SRC, join(SRC, "hosted", twin))} lacks`).toEqual([])
		}
	})
})
