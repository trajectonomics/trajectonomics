import { copyFileSync, existsSync, mkdirSync } from "node:fs"
import type { Random } from "@trajectonomics/sync-core"
import { markRestored } from "../core/index"
import { backupProblem } from "./database-check"
import { takeLock } from "./lock"
import { type DataPaths, dataPathsOf } from "./paths"
import { RefusedError } from "./refused"
import { createSqliteStorage, openDatabase, raiseWrites, writesOf } from "./sqlite"
import { clearRestoring, markRestoring, readState, writeState } from "./state"
import { removeDatabaseFiles, swapIn } from "./swap"

export type RestoreReport = { readonly spaces: number; readonly accounts: number }

type Built = { readonly report: RestoreReport; readonly writes: number }

/**
 * Brings a backup back over a data directory, offline. The backup is proved first and the restored
 * database is built beside the live one, so a backup that fails a check, or a failure before the swap,
 * leaves the data as it was. The live database is kept as `relay.sqlite.before-restore`, and an older
 * one moves to `relay.sqlite.before-restore.<n>`, never deleted. Every space
 * and account gets a new generation, and the write count never goes below the last clean stop's (root
 * ADR 0002, decision 11). A restore interrupted after the swap leaves `RESTORING`, which refuses a start
 * until it is run again.
 */
export function restoreDataDir(dir: string, file: string, random: Random): RestoreReport {
	if (!existsSync(file)) throw new RefusedError(`no backup at ${file}`)
	mkdirSync(dir, { recursive: true })
	const paths = dataPathsOf(dir)
	const lock = takeLock(paths)
	try {
		return restoreHeld(paths, file, random)
	} finally {
		lock.release()
	}
}

function restoreHeld(paths: DataPaths, file: string, random: Random): RestoreReport {
	const recorded = readState(paths) ?? 0
	// A marker an interrupted restore left stays until a restore finishes, so a failed retry keeps refusing starts.
	const interrupted = existsSync(paths.restoring)
	markRestoring(paths)
	let built: Built
	try {
		built = buildReplacement(paths, file, recorded, random)
		swapIn(paths)
	} catch (error) {
		removeDatabaseFiles(paths.replacement)
		if (!interrupted) clearRestoring(paths)
		throw error
	}
	writeState(paths, built.writes)
	clearRestoring(paths)
	return built.report
}

/** Proves the backup, copies it beside the live database, and renews it: new generations, the write count raised. */
function buildReplacement(paths: DataPaths, file: string, recorded: number, random: Random): Built {
	const problem = backupProblem(file)
	if (problem !== undefined) throw new RefusedError(`${file} is not a usable backup: ${problem}`)
	removeDatabaseFiles(paths.replacement)
	copyFileSync(file, paths.replacement)
	const db = openDatabase(paths.replacement)
	try {
		return db.transaction((): Built => {
			const storage = createSqliteStorage(db)
			markRestored(storage, random)
			raiseWrites(db, recorded)
			return {
				report: { spaces: storage.spaceIds().length, accounts: storage.accountIds().length },
				writes: writesOf(db),
			}
		})()
	} finally {
		db.close()
	}
}
