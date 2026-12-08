import type { Database } from "bun:sqlite"
import { mkdirSync } from "node:fs"
import { type DirectoryLock, takeLock } from "./lock"
import { type DataPaths, dataPathsOf } from "./paths"
import { openDatabase, writesOf } from "./sqlite"
import { refuseIfOlder, refuseIfRestoring } from "./state"

/** A data directory this process holds: its open database, its paths for the stop, and its lock. */
export type DataStore = {
	readonly db: Database
	readonly paths: DataPaths
	readonly lock: DirectoryLock
}

/**
 * Opens a data directory for serving: takes the lock, refuses a directory mid-restore or holding a
 * database older than its last clean stop, and opens the database. A refusal releases the lock.
 */
export function openDataStore(dir: string): DataStore {
	mkdirSync(dir, { recursive: true })
	const paths = dataPathsOf(dir)
	const lock = takeLock(paths)
	try {
		refuseIfRestoring(paths)
		const db = openDatabase(paths.database)
		try {
			refuseIfOlder(paths, writesOf(db))
		} catch (error) {
			db.close()
			throw error
		}
		return { db, paths, lock }
	} catch (error) {
		lock.release()
		throw error
	}
}
