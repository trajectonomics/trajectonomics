import { join } from "node:path"

/** The files a data directory holds (root ADR 0002, decision 11). */
export type DataPaths = {
	readonly dir: string
	readonly database: string
	/** The live database moved aside by a restore, with its write-ahead files. */
	readonly before: string
	/** The restored database, built beside the live one before the swap. */
	readonly replacement: string
	readonly state: string
	readonly restoring: string
	readonly lock: string
}

export function dataPathsOf(dir: string): DataPaths {
	const database = join(dir, "relay.sqlite")
	return {
		dir,
		database,
		before: `${database}.before-restore`,
		replacement: `${database}.restoring`,
		state: join(dir, "relay.state"),
		restoring: join(dir, "RESTORING"),
		lock: join(dir, "relay.lock"),
	}
}
