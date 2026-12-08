import { mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const made: string[] = []

/** A fresh scratch directory under `~/.cache`, which AGENTS.md rule 8 asks for instead of `/tmp`. */
export function makeTempDir(): string {
	const base = join(homedir(), ".cache", "relay-tests")
	mkdirSync(base, { recursive: true })
	const dir = mkdtempSync(join(base, "run-"))
	made.push(dir)
	return dir
}

/** Removes every directory `makeTempDir` made by this process, and nothing else. */
export function removeTempDirs(): void {
	for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true })
}
