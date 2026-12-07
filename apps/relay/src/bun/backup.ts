import { existsSync } from "node:fs"
import { dataPathsOf } from "./paths"
import { RefusedError } from "./refused"
import { openDatabase } from "./sqlite"

/** Writes a consistent copy of the database to a new file, while the server may keep running (`VACUUM INTO`). */
export function backupDataDir(dir: string, file: string): void {
	const paths = dataPathsOf(dir)
	if (!existsSync(paths.database)) throw new RefusedError(`no database in ${dir}`)
	if (existsSync(file)) throw new RefusedError(`${file} already exists; choose a new file`)
	const db = openDatabase(paths.database)
	try {
		db.run("VACUUM INTO ?", [file])
	} finally {
		db.close()
	}
}
