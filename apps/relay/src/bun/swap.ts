import { existsSync, renameSync, rmSync } from "node:fs"
import type { DataPaths } from "./paths"

/** A database file and the write-ahead files SQLite keeps beside it. */
const SUFFIXES = ["", "-wal", "-shm"] as const

/** Deletes a database with its write-ahead files, if they exist. */
export function removeDatabaseFiles(path: string): void {
	for (const suffix of SUFFIXES) rmSync(`${path}${suffix}`, { force: true })
}

/**
 * Moves the live database, with its write-ahead files, to `before`, replacing an older one, and puts
 * the replacement in its place. A failure part way moves the live database back.
 */
export function swapIn(paths: DataPaths): void {
	removeDatabaseFiles(paths.before)
	const moved: string[] = []
	try {
		for (const suffix of SUFFIXES) {
			if (!existsSync(`${paths.database}${suffix}`)) continue
			renameSync(`${paths.database}${suffix}`, `${paths.before}${suffix}`)
			moved.push(suffix)
		}
		renameSync(paths.replacement, paths.database)
	} catch (error) {
		for (const suffix of moved) renameSync(`${paths.before}${suffix}`, `${paths.database}${suffix}`)
		throw error
	}
}
