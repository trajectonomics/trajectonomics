import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs"
import type { Random } from "@trajectonomics/sync-core"
import { markRestored } from "../core/index"
import { releaseLock, takeLock } from "./lock"
import { type DataPaths, dataPathsOf } from "./paths"
import { RefusedError } from "./refused"
import { createSqliteStorage, openDatabase, raiseWrites, writesOf } from "./sqlite"
import { clearRestoring, markRestoring, readState, writeState } from "./state"

export type RestoreReport = { readonly spaces: number; readonly accounts: number }

/**
 * Brings a backup back over a data directory, offline: every space and account gets a new generation,
 * and the write count never goes below the last clean stop's (root ADR 0002, decision 11). A restore
 * interrupted part way leaves `RESTORING`, which refuses a start until it is run again.
 */
export function restoreDataDir(dir: string, file: string, random: Random): RestoreReport {
	if (!existsSync(file)) throw new RefusedError(`no backup at ${file}`)
	mkdirSync(dir, { recursive: true })
	const paths = dataPathsOf(dir)
	takeLock(paths)
	try {
		return restoreHeld(paths, file, random)
	} finally {
		releaseLock(paths)
	}
}

function restoreHeld(paths: DataPaths, file: string, random: Random): RestoreReport {
	const recorded = readState(paths) ?? 0
	markRestoring(paths)
	copyOver(paths, file)
	const db = openDatabase(paths.database)
	let renewed: RestoreReport & { readonly writes: number }
	try {
		renewed = db.transaction(() => {
			const storage = createSqliteStorage(db)
			markRestored(storage, random)
			raiseWrites(db, recorded)
			return {
				spaces: storage.spaceIds().length,
				accounts: storage.accountIds().length,
				writes: writesOf(db),
			}
		})()
	} finally {
		db.close()
	}
	writeState(paths, renewed.writes)
	clearRestoring(paths)
	return { spaces: renewed.spaces, accounts: renewed.accounts }
}

/** Replaces the database with the backup, and drops the write-ahead files that belonged to the old one. */
function copyOver(paths: DataPaths, file: string): void {
	rmSync(`${paths.database}-wal`, { force: true })
	rmSync(`${paths.database}-shm`, { force: true })
	copyFileSync(file, paths.database)
}
