import { describe, expect, it } from "bun:test"
import { lstatSync, readFileSync } from "node:fs"
import { join } from "node:path"
// `typescript` 7 is the native compiler and has no in-memory parser, so parse with the classic
// compiler that the app packages already use (`typescript-classic` in package.json).
import * as ts from "typescript-classic"
import {
	type Allowance,
	biomeConfigExtendsShared,
	type Drift,
	describe as describeDrift,
	driftsIn,
	isAllowed,
	type PackageConfig,
} from "./shared-config"
import allowlist from "./shared-config.allowlist.json"
import { tsconfigReachesShared } from "./tsconfig-chain"

const ROOT = join(import.meta.dir, "..", "..")

/** Every tracked regular file of the repository, in git's order. */
const trackedFiles = Bun.spawnSync(["git", "ls-files", "-z"], { cwd: ROOT })
	.stdout.toString()
	.split("\0")
	.filter((path) => path.length > 0 && lstatSync(join(ROOT, path)).isFile())

const tracked = new Set(trackedFiles)
const read = (path: string): string => readFileSync(join(ROOT, path), "utf8")

/** A field of a parsed JSON value, or undefined when the value has no such field. */
function fieldOf(value: unknown, field: string): unknown {
	if (typeof value !== "object" || value === null) return undefined
	return Reflect.get(value, field)
}

/** The directory of a repo-relative path, "." at the root. */
function directoryOf(path: string): string {
	const slash = path.lastIndexOf("/")
	return slash < 0 ? "." : path.slice(0, slash)
}

/** JSONC as the repo writes it, parsed by the classic compiler's config parser. */
function parseJsonc(path: string, text: string): unknown | undefined {
	const parsed = ts.parseConfigFileTextToJson(path, text)
	return parsed.error === undefined ? parsed.config : undefined
}

function biomeVersionOf(manifest: unknown): string | undefined {
	for (const field of [
		"dependencies",
		"devDependencies",
		"peerDependencies",
		"optionalDependencies",
	]) {
		const version = fieldOf(fieldOf(manifest, field), "@biomejs/biome")
		if (typeof version === "string") return version
	}
	return undefined
}

const packages: PackageConfig[] = trackedFiles
	.filter((path) => path === "package.json" || path.endsWith("/package.json"))
	.map((path) => {
		const directory = directoryOf(path)
		const manifest: unknown = JSON.parse(read(path))
		const lint = fieldOf(fieldOf(manifest, "scripts"), "lint")
		const biomePath = directory === "." ? "biome.json" : `${directory}/biome.json`
		return {
			directory,
			lintScript: typeof lint === "string" ? lint : undefined,
			biomeConfig: tracked.has(biomePath) ? parseJsonc(biomePath, read(biomePath)) : undefined,
			biomeVersion: biomeVersionOf(manifest),
		}
	})

const tsconfigs = new Map<string, unknown>()
for (const path of trackedFiles) {
	if (/(^|\/)tsconfig(\.[^/]+)?\.json$/.test(path))
		tsconfigs.set(path, parseJsonc(path, read(path)))
}

describe("shared config", () => {
	it("accepts a biome.json extending tooling/config as a string or a list, resolved from its package", () => {
		expect(
			biomeConfigExtendsShared("apps/web", { extends: "../../tooling/config/biome/base.json" }),
		).toBe(true)
		expect(
			biomeConfigExtendsShared("apps/web", { extends: ["../../tooling/config/biome/base.json"] }),
		).toBe(true)
		expect(
			biomeConfigExtendsShared("packages/core/sim", {
				extends: ["../../../tooling/config/biome/deterministic.json"],
			}),
		).toBe(true)
		expect(biomeConfigExtendsShared("apps/web", {})).toBe(false)
		expect(biomeConfigExtendsShared("apps/web", { extends: "../elsewhere.json" })).toBe(false)
		expect(biomeConfigExtendsShared("packages/core", undefined)).toBe(false)
	})

	it("flags a Biome lint with no biome.json, a biome.json not extending shared, and an unpinned Biome", () => {
		const found = driftsIn(
			[
				{
					directory: "a",
					lintScript: "biome ci .",
					biomeConfig: { extends: ["../tooling/config/biome/base.json"] },
					biomeVersion: "2.6.3",
				},
				{ directory: "b", lintScript: "biome ci ." },
				{ directory: "c", lintScript: "turbo run lint" },
				{
					directory: "d",
					lintScript: "biome ci .",
					biomeConfig: { extends: "./elsewhere.json" },
					biomeVersion: "2.5.0",
				},
			],
			new Map(),
		)
		expect(found.map((drift) => `${drift.check} ${drift.directory}`)).toEqual([
			"biome-extends b",
			"biome-extends d",
			"biome-version d",
		])
	})

	it("follows a tsconfig extends chain through a local base and a list, and stops at a cycle", () => {
		const configs = new Map<string, unknown>([
			["x/tsconfig.json", { extends: ["$app/tsconfig", "./tsconfig.base.json"] }],
			["x/tsconfig.base.json", { extends: "../tooling/config/tsconfig/base.json" }],
			["y/tsconfig.json", { extends: "./tsconfig.base.json" }],
			["y/tsconfig.base.json", {}],
			["z/tsconfig.json", { extends: "./tsconfig.json" }],
		])
		expect(tsconfigReachesShared("x/tsconfig.json", configs)).toBe(true)
		expect(tsconfigReachesShared("x/tsconfig.base.json", configs)).toBe(true)
		expect(tsconfigReachesShared("y/tsconfig.json", configs)).toBe(false)
		expect(tsconfigReachesShared("z/tsconfig.json", configs)).toBe(false)
	})

	it("reads JSONC comments and trailing commas without touching string contents", () => {
		expect(
			parseJsonc(
				"x/tsconfig.json",
				'{ /* c */ "extends": "./x.json", // note\n "u": "http://y", }',
			),
		).toEqual({
			extends: "./x.json",
			u: "http://y",
		})
	})

	it("names a drift and matches an allowance by check and directory", () => {
		const drift: Drift = {
			check: "biome-extends",
			directory: "b",
			path: "b/biome.json",
			detail: "has a Biome lint script but no biome.json",
		}
		expect(describeDrift(drift)).toContain("b/biome.json")
		expect(describeDrift(drift)).toContain("biome-extends in b")
		expect(isAllowed(drift, [{ check: "biome-extends", directory: "b", reason: "kept" }])).toBe(
			true,
		)
		expect(isAllowed(drift, [{ check: "biome-version", directory: "b", reason: "kept" }])).toBe(
			false,
		)
		expect(isAllowed(drift, [{ check: "biome-extends", directory: "a", reason: "kept" }])).toBe(
			false,
		)
	})

	const found = driftsIn(packages, tsconfigs)

	it("extends the shared config from every package and tsconfig, unless an allowance names the drift", () => {
		const unlisted = found.filter((drift) => !isAllowed(drift, allowlist as Allowance[]))
		expect(unlisted.map(describeDrift)).toEqual([])
	})

	it("keeps each allowance tied to a drift that still exists, so a fixed one leaves no stale entry", () => {
		const stale = (allowlist as Allowance[]).filter(
			(allowance) => !found.some((drift) => isAllowed(drift, [allowance])),
		)
		expect(stale.map((allowance) => `${allowance.check} ${allowance.directory}`)).toEqual([])
	})

	it("gives every allowance a one-line reason", () => {
		for (const allowance of allowlist as Allowance[]) {
			expect(allowance.reason.trim().length).toBeGreaterThan(0)
			expect(allowance.reason.includes("\n")).toBe(false)
		}
	})
})
