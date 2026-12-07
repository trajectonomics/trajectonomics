import { readFileSync, rmSync, writeFileSync } from "node:fs"
import type { DataPaths } from "./paths"
import { RefusedError } from "./refused"

/** Records this process as the holder of a data directory. A lock whose pid is gone is stale and is taken over. */
export function takeLock(paths: DataPaths): void {
	const holder = holderOf(paths)
	if (holder !== undefined && isAlive(holder)) {
		throw new RefusedError(`another relay holds ${paths.dir} (pid ${holder}); stop it first`)
	}
	writeFileSync(paths.lock, `${process.pid}\n`)
}

/** Removes the lock when this process holds it. */
export function releaseLock(paths: DataPaths): void {
	if (holderOf(paths) === process.pid) rmSync(paths.lock, { force: true })
}

function holderOf(paths: DataPaths): number | undefined {
	try {
		const pid = Number(readFileSync(paths.lock, "utf8").trim())
		return Number.isSafeInteger(pid) && pid > 0 ? pid : undefined
	} catch {
		return undefined
	}
}

/** A signal of 0 asks the kernel whether the pid exists; `EPERM` means it does, under another user. */
function isAlive(pid: number): boolean {
	try {
		process.kill(pid, 0)
		return true
	} catch (error) {
		return (error as { code?: unknown }).code === "EPERM"
	}
}
