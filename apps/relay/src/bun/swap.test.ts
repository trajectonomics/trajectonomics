import { afterAll, expect, test } from "bun:test"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { dataPathsOf } from "./paths"
import { restoreDataDir } from "./restore"
import { systemRandom } from "./server"
import { swapIn } from "./swap"
import { makeTempDir, removeTempDirs } from "./test-temp"

afterAll(removeTempDirs)

test("a swap whose replacement cannot be renamed moves the live database and its WAL back", () => {
	const paths = dataPathsOf(makeTempDir())
	writeFileSync(paths.database, "live")
	writeFileSync(`${paths.database}-wal`, "live wal")
	// No replacement file, so its rename fails after the live files have moved aside.
	expect(() => swapIn(paths)).toThrow()
	expect(readFileSync(paths.database, "utf8")).toBe("live")
	expect(readFileSync(`${paths.database}-wal`, "utf8")).toBe("live wal")
	expect(existsSync(paths.before)).toBe(false)
})

test("a swap keeps an older before-restore as before-restore.<n>, never deleting one", () => {
	const paths = dataPathsOf(makeTempDir())
	writeFileSync(paths.before, "oldest")
	writeFileSync(`${paths.before}.1`, "older")
	writeFileSync(paths.database, "live")
	writeFileSync(paths.replacement, "restored")
	swapIn(paths)
	expect(readFileSync(paths.database, "utf8")).toBe("restored")
	expect(readFileSync(paths.before, "utf8")).toBe("live")
	expect(readFileSync(`${paths.before}.1`, "utf8")).toBe("older")
	expect(readFileSync(`${paths.before}.2`, "utf8")).toBe("oldest")
})

test("a swap after a crash that left no live database keeps the data it had moved aside", () => {
	const paths = dataPathsOf(makeTempDir())
	writeFileSync(paths.before, "the only copy")
	writeFileSync(paths.replacement, "restored")
	swapIn(paths)
	expect(readFileSync(paths.database, "utf8")).toBe("restored")
	expect(readFileSync(`${paths.before}.1`, "utf8")).toBe("the only copy")
})

test("a bad backup leaves in place the RESTORING an interrupted restore wrote", () => {
	const dir = makeTempDir()
	const paths = dataPathsOf(dir)
	writeFileSync(paths.restoring, "restore in progress\n")
	const bad = `${makeTempDir()}/text.sqlite`
	writeFileSync(bad, "not a database\n")
	expect(() => restoreDataDir(dir, bad, systemRandom)).toThrow(/not a usable backup/)
	expect(existsSync(paths.restoring)).toBe(true)
})
