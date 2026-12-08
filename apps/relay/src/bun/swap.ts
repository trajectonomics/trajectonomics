import { existsSync, renameSync, rmSync } from "node:fs"
import type { DataPaths } from "./paths"

/** A database file and the write-ahead files SQLite keeps beside it. */
const SUFFIXES = ["", "-wal", "-shm"] as const

const present = (path: string): boolean => SUFFIXES.some((suffix) => existsSync(`${path}${suffix}`))

/** Deletes a database with its write-ahead files, if they exist. */
export function removeDatabaseFiles(path: string): void {
	for (const suffix of SUFFIXES) rmSync(`${path}${suffix}`, { force: true })
}

/** Moves a database, with its write-ahead files, from `from` to `to`, and returns the suffixes it moved. */
function moveDatabase(from: string, to: string): string[] {
	const moved: string[] = []
	for (const suffix of SUFFIXES) {
		if (!existsSync(`${from}${suffix}`)) continue
		renameSync(`${from}${suffix}`, `${to}${suffix}`)
		moved.push(suffix)
	}
	return moved
}

/**
 * Moves the live database, with its write-ahead files, to `before` and puts the replacement in its
 * place. An older `before` is never deleted: it moves to the first free `before.<n>`, because after an
 * interrupted restore it can hold the only copy of the data. A failure part way moves the live
 * database back.
 */
export function swapIn(paths: DataPaths): void {
	if (present(paths.before)) {
		let n = 1
		while (present(`${paths.before}.${n}`)) n += 1
		moveDatabase(paths.before, `${paths.before}.${n}`)
	}
	const moved = moveDatabase(paths.database, paths.before)
	try {
		renameSync(paths.replacement, paths.database)
	} catch (error) {
		for (const suffix of moved) renameSync(`${paths.before}${suffix}`, `${paths.database}${suffix}`)
		throw error
	}
}
