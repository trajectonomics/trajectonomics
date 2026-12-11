import { describe, expect, it } from "bun:test"
import { lstatSync } from "node:fs"
import { join } from "node:path"
import { ALLOWED, isChecked, reasonNamesExistingPath, unremovedTempDirs } from "./temp-dirs"

const ROOT = join(import.meta.dir, "..", "..")

/** Every tracked regular file of the repository, in git's order. Symlinks are links, not content. */
const trackedFiles = Bun.spawnSync(["git", "ls-files", "-z"], { cwd: ROOT })
	.stdout.toString()
	.split("\0")
	.filter((path) => path.length > 0 && lstatSync(join(ROOT, path)).isFile())

describe("temporary directories made by a source file", () => {
	it("names a file that makes one and never removes it", () => {
		const files = [
			{ path: "a.test.ts", text: 'const dir = await mkdtemp(join(tmpdir(), "traj-"))' },
			{ path: "b.ts", text: 'const dir = mkdtempSync(join(tmpdir(), "x-"))' },
		]
		expect(unremovedTempDirs(files)).toEqual(["a.test.ts", "b.ts"])
	})

	it("passes a file that removes what it makes, or makes nothing", () => {
		const files = [
			{ path: "a.ts", text: "const d = await mkdtemp(p)\nawait rm(d, { recursive: true })" },
			{ path: "b.ts", text: "const d = mkdtempSync(p)\nrmSync(d, { recursive: true })" },
			{ path: "c.ts", text: "const d = makeTempDir()" },
			{ path: "d.ts", text: "const mkdtempPrefix = 'traj-'" },
		]
		expect(unremovedTempDirs(files)).toEqual([])
	})

	it("does not count an rm that appears only in a line comment", () => {
		const files = [
			{ path: "a.ts", text: "const d = await mkdtemp(p) // then rm(d) in the caller\n" },
		]
		expect(unremovedTempDirs(files)).toEqual(["a.ts"])
	})

	it("does not read a /* inside a string as the start of a block comment", () => {
		const files = [
			{
				path: "a.ts",
				text: 'const d = mkdtempSync(p)\nconst g = "**/*.ts"\nrmSync(d)\n/** doc */\n',
			},
		]
		expect(unremovedTempDirs(files)).toEqual([])
	})

	it("does not read a /* inside a line comment as the start of a block comment", () => {
		const files = [
			{
				path: "a.ts",
				text: "const d = mkdtempSync(p)\n// every file under src/*\nrmSync(d)\n/** doc */\n",
			},
		]
		expect(unremovedTempDirs(files)).toEqual([])
	})

	it("keeps an escaped quote or a template literal whole, so its /* is not a comment", () => {
		const files = [
			{ path: "a.ts", text: "const d = mkdtempSync(p)\nconst g = `**/*.ts`\nrmSync(d)\n" },
			{
				path: "b.ts",
				text: 'const d = mkdtempSync(p)\nconst g = "a \\" **/*.ts"\nrmSync(d)\n',
			},
		]
		expect(unremovedTempDirs(files)).toEqual([])
	})

	it("does not count a commented-out rm after a quote in a regex literal", () => {
		const files = [
			{ path: "a.ts", text: 'const d = mkdtempSync(p)\nconst r = /[",]/\n// then rm(d)\n' },
			{ path: "b.ts", text: "const d = mkdtempSync(p)\nconst q = /'/g\n// then rm(d)\n" },
		]
		expect(unremovedTempDirs(files)).toEqual(["a.ts", "b.ts"])
	})

	it("counts a real rmSync after a regex literal that looks like a comment", () => {
		const files = [
			{ path: "a.ts", text: "const d = mkdtempSync(p)\nconst r = /\\/*$/\nrmSync(d)\n" },
		]
		expect(unremovedTempDirs(files)).toEqual([])
	})

	it("counts a real rmSync after a string that contains a line comment", () => {
		const files = [
			{ path: "a.ts", text: 'const d = mkdtempSync(p)\nconst u = "http://x"\nrmSync(d)\n' },
		]
		expect(unremovedTempDirs(files)).toEqual([])
	})

	it("does not count an rm in a comment inside a template substitution", () => {
		const files = [
			{ path: "a.ts", text: "const d = mkdtempSync(p)\nconst t = `\u0024{a /* rm(d) */}`\n" },
		]
		expect(unremovedTempDirs(files)).toEqual(["a.ts"])
	})

	it("does not count an rm that appears only in a block or JSDoc comment", () => {
		const files = [
			{ path: "a.ts", text: "const d = await mkdtemp(p)\n/* then rm(d) in the caller */\n" },
			{
				path: "b.ts",
				text: "const d = mkdtempSync(p)\n/** The caller does rm(d) when it is done. */\n",
			},
		]
		expect(unremovedTempDirs(files)).toEqual(["a.ts", "b.ts"])
	})

	it("flags a file that makes more directories than it removes, and passes one that removes as many", () => {
		const files = [
			{
				path: "a.ts",
				text: "const a = mkdtempSync(p)\nconst b = mkdtempSync(p)\nconst c = mkdtempSync(p)\nrmSync(a, { recursive: true })",
			},
			{
				path: "b.ts",
				text: "const a = mkdtempSync(p)\nconst b = mkdtempSync(p)\nrmSync(a, { recursive: true })\nrm(b, { recursive: true })",
			},
			{
				path: "c.ts",
				text: "const a = mkdtempSync(p)\nrmSync(a, { recursive: true })\nrmSync(a, { recursive: true })",
			},
		]
		expect(unremovedTempDirs(files)).toEqual(["a.ts"])
	})

	it("does not count a commented-out rm toward the removals", () => {
		const files = [
			{
				path: "a.ts",
				text: "const a = mkdtempSync(p)\nconst b = mkdtempSync(p)\nrmSync(a, { recursive: true }) // then rmSync(b) in the caller\n",
			},
		]
		expect(unremovedTempDirs(files)).toEqual(["a.ts"])
	})

	it("still flags a removal through an alias or a spawned rm, as before", () => {
		const files = [
			{
				path: "a.ts",
				text: "const d = mkdtempSync(p)\nconst remove = rmSync\nremove(d, { recursive: true })",
			},
			{ path: "b.ts", text: 'const d = mkdtempSync(p)\nspawn("rm", ["-rf", d])' },
		]
		expect(unremovedTempDirs(files)).toEqual(["a.ts", "b.ts"])
	})

	it("exempts a file whose helper removes the directory, and only with a reason", () => {
		const files = [{ path: "a.ts", text: "const d = mkdtempSync(p)" }]
		const allowed = new Map([
			[
				"a.ts",
				"Its rmSync(sandbox, { recursive: true }) in skills/customer/scripts/skills-lock.test.ts removes the outer sandbox and every directory made inside it.",
			],
		])
		expect(unremovedTempDirs(files, allowed)).toEqual([])
		expect(unremovedTempDirs(files, new Map([["b.ts", "another file"]]))).toEqual(["a.ts"])
	})

	it("accepts a reason naming an existing repo path and rejects one naming none", () => {
		expect(
			reasonNamesExistingPath(
				"removed by the sweep in tooling/guards/temp-dirs.ts when the run ends",
				trackedFiles,
			),
		).toBe(true)
		expect(reasonNamesExistingPath("the sweep in temp-dir.ts removes it", trackedFiles)).toBe(false)
	})

	it("gives every ALLOWED reason an existing repo-relative path", () => {
		const unnamed = [...ALLOWED]
			.filter(([, reason]) => !reasonNamesExistingPath(reason, trackedFiles))
			.map(([path]) => path)
		expect(unnamed).toEqual([])
	})

	it("reads source code outside build output and vendored skills", () => {
		expect(isChecked("apps/web/scripts/loans.test.ts")).toBe(true)
		expect(isChecked("tooling/release/version.test.ts")).toBe(true)
		expect(isChecked("apps/cli/dist/index.js")).toBe(false)
		expect(isChecked(".agents/skills/x/index.ts")).toBe(false)
		expect(isChecked("apps/cli/README.md")).toBe(false)
	})

	it("is removed by every tracked file of the repository that makes one", async () => {
		const files = await Promise.all(
			trackedFiles.filter(isChecked).map(async (path) => ({
				path,
				text: await Bun.file(join(ROOT, path)).text(),
			})),
		)
		expect(unremovedTempDirs(files)).toEqual([])
	})
})
