import { Database } from "bun:sqlite"
import type { DataPaths } from "./paths"
import { RefusedError } from "./refused"

/** A data directory this process holds. `release` gives it up; the kernel gives it up when the process dies. */
export type DirectoryLock = { readonly release: () => void }

/**
 * Holds a data directory for this process's life: an exclusive SQLite lock on `relay.lock`, taken
 * without waiting. It is a kernel lock, not a pid, so a container restarted after a hard kill (a new
 * pid namespace) starts again. Another live holder refuses with no pid.
 */
export function takeLock(paths: DataPaths): DirectoryLock {
	const db = new Database(paths.lock, { create: true })
	try {
		db.exec("PRAGMA locking_mode = EXCLUSIVE; PRAGMA busy_timeout = 0; BEGIN EXCLUSIVE")
	} catch (error) {
		db.close()
		if (isBusy(error)) throw new RefusedError(`another relay holds ${paths.dir}; stop it first`)
		throw error
	}
	return { release: () => db.close() }
}

function isBusy(error: unknown): boolean {
	const code = (error as { code?: unknown }).code
	const message = error instanceof Error ? error.message : String(error)
	return code === "SQLITE_BUSY" || /database is locked/.test(message)
}
