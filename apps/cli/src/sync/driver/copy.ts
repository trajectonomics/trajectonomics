import type { Database } from "bun:sqlite"
import {
	chmodSync,
	existsSync,
	mkdirSync,
	readdirSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs"
import { join } from "node:path"
import { type AppError, fail } from "../../errors"

/** Copies older than this many whole days are removed when a new copy is made (ADR-0095 §3). */
export const KEEP_COPY_DAYS: number = 7

const DAY_MS = 86_400_000
const COPY_NAME = /^(\d{4}-\d{2}-\d{2})\.db$/

/**
 * Copies the ledger to `sync/copies/<YYYY-MM-DD>.db` (UTC) before the first write of a day, mode 0600, and
 * removes copies older than seven days. A copy that fails is `sync_copy_failed`, and the write does not run.
 */
export function ensureDailyCopy(home: string, db: Database, nowMs: number): AppError | undefined {
	const today = new Date(nowMs).toISOString().slice(0, 10)
	const directory = join(home, "sync", "copies")
	const path = join(directory, `${today}.db`)
	if (existsSync(path)) return undefined
	// The copy is written under a temporary name and renamed into place: a copy that fails must never leave
	// `<date>.db` behind, because the next run would take that file for today's copy and skip making one.
	const temporary = `${path}.tmp`
	try {
		mkdirSync(directory, { recursive: true, mode: 0o700 })
		rmSync(temporary, { force: true })
		// VACUUM INTO takes a new or empty file; an empty one made at mode 0600 keeps the copy private from its first byte.
		writeFileSync(temporary, "", { mode: 0o600 })
		db.run("VACUUM INTO ?1", [temporary])
		chmodSync(temporary, 0o600)
		renameSync(temporary, path)
	} catch (error) {
		discard(temporary)
		return fail("sync_copy_failed", {
			cause: error,
			details: { path },
			hint: "Check that the data directory is writable, then run the command again.",
		})
	}
	pruneCopies(directory, today)
	return undefined
}

/** Removes the temporary copy of a failed copy. One that cannot be removed is left, and the next copy removes it first. */
function discard(temporary: string): void {
	try {
		rmSync(temporary, { force: true })
	} catch {
		// Left for the next copy, which removes a leftover temporary file before it writes its own.
	}
}

/** Removes every copy whose date is more than `KEEP_COPY_DAYS` before `today`. A copy that cannot be removed stays. */
function pruneCopies(directory: string, today: string): void {
	const todayMs = Date.parse(`${today}T00:00:00.000Z`)
	for (const name of readdirSync(directory)) {
		const match = COPY_NAME.exec(name)
		if (match?.[1] === undefined) continue
		const ageDays = (todayMs - Date.parse(`${match[1]}T00:00:00.000Z`)) / DAY_MS
		if (ageDays > KEEP_COPY_DAYS) {
			try {
				rmSync(join(directory, name), { force: true })
			} catch {
				// Left for the next copy: a copy that cannot be removed never stops this write.
			}
		}
	}
}
