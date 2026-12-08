import { Database } from "bun:sqlite"
import { existsSync } from "node:fs"
import { schemaProblem } from "./database-check"
import { dataPathsOf } from "./paths"
import { RefusedError } from "./refused"

/**
 * Writes a consistent copy of the database to a new file, while the server may keep running (`VACUUM
 * INTO`). The database is opened read-only and never migrated: a schema this binary doesn't know is refused.
 */
export function backupDataDir(dir: string, file: string): void {
	const paths = dataPathsOf(dir)
	if (!existsSync(paths.database)) throw new RefusedError(`no database in ${dir}`)
	if (existsSync(file)) throw new RefusedError(`${file} already exists; choose a new file`)
	const db = new Database(paths.database, { readonly: true })
	try {
		const problem = schemaProblem(db)
		if (problem !== undefined)
			throw new RefusedError(`${paths.database} can't be backed up: ${problem}`)
		db.run("VACUUM INTO ?", [file])
	} finally {
		db.close()
	}
}
