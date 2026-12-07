import { join } from "node:path"

/** The files a data directory holds (root ADR 0002, decision 11). */
export type DataPaths = {
	readonly dir: string
	readonly database: string
	readonly state: string
	readonly restoring: string
	readonly lock: string
}

export function dataPathsOf(dir: string): DataPaths {
	return {
		dir,
		database: join(dir, "relay.sqlite"),
		state: join(dir, "relay.state"),
		restoring: join(dir, "RESTORING"),
		lock: join(dir, "relay.lock"),
	}
}
