import { mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { homedir } from "node:os"
import { join, resolve } from "node:path"

const made: string[] = []

/** Where every run keeps its scratch: `SYNC_E2E_TMP`, else `~/.cache/sync-e2e`. AGENTS.md rule 8 forbids `/tmp`. */
export function tempBase(): string {
	return resolve(process.env["SYNC_E2E_TMP"] || join(homedir(), ".cache", "sync-e2e"))
}

/** A fresh directory under `tempBase()`, named after `prefix`. Only `removeTempDirs` removes it. */
export function makeTempDir(prefix: string): string {
	const base = tempBase()
	mkdirSync(base, { recursive: true })
	const dir = mkdtempSync(join(base, `${prefix}-`))
	made.push(dir)
	return dir
}

/** The directories `makeTempDir` made and nothing has removed yet, so a failure can name them. */
export function tempDirs(): readonly string[] {
	return [...made]
}

/** Removes every directory `makeTempDir` made in this process, and nothing else. */
export function removeTempDirs(): void {
	for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true })
}
