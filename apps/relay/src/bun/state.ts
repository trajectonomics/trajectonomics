import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import type { DataPaths } from "./paths"
import { RefusedError } from "./refused"

/** The write count a clean stop recorded, or `undefined` when there is no record (a new or a crashed directory). */
export function readState(paths: DataPaths): number | undefined {
	if (!existsSync(paths.state)) return undefined
	const parsed = parseJson(readFileSync(paths.state, "utf8"))
	const writes = (parsed as { writes?: unknown } | undefined)?.writes
	if (typeof writes !== "number" || !Number.isSafeInteger(writes) || writes < 0) {
		throw new RefusedError(`${paths.state} is not a clean-shutdown record; remove it to start`)
	}
	return writes
}

/** Records the write count on a clean stop, through a temporary file so a crash never leaves half a record. */
export function writeState(paths: DataPaths, writes: number): void {
	const temporary = `${paths.state}.tmp`
	writeFileSync(temporary, `${JSON.stringify({ writes })}\n`)
	renameSync(temporary, paths.state)
}

/** Refuses a start while a restore is running or was interrupted. */
export function refuseIfRestoring(paths: DataPaths): void {
	if (existsSync(paths.restoring)) {
		throw new RefusedError(
			`${paths.dir} is mid-restore (RESTORING exists); run \`relay restore <file>\` again`,
		)
	}
}

export function markRestoring(paths: DataPaths): void {
	writeFileSync(paths.restoring, "restore in progress\n")
}

export function clearRestoring(paths: DataPaths): void {
	rmSync(paths.restoring, { force: true })
}

/**
 * Refuses a database older than the one this directory last stopped cleanly with: it was restored
 * from an old backup, or replaced. A crash leaves an older record, which never refuses.
 */
export function refuseIfOlder(paths: DataPaths, databaseWrites: number): void {
	const recorded = readState(paths)
	if (recorded !== undefined && recorded > databaseWrites) {
		throw new RefusedError(
			"this database is older than the one this relay last shut down cleanly; bring a backup back with `relay restore`",
		)
	}
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text)
	} catch {
		return undefined
	}
}
