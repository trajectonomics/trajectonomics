import { createSqlStorage } from "../sql/storage"
import { type DurableSql, durableSqlDb, migrateDurable } from "./sql"
import { runScript } from "./test-script"

/** The part of a Durable Object's state the script uses, typed structurally so no Workers types are needed. */
type ScriptState = { storage: { sql: DurableSql; transactionSync<T>(fn: () => T): T } }

/** A Durable Object that migrates its SQL, runs the script over it and returns the transcript. */
export class ScriptObject {
	readonly state: ScriptState

	constructor(state: ScriptState) {
		this.state = state
	}

	fetch(): Response {
		const sql = this.state.storage.sql
		migrateDurable(sql, (fn) => this.state.storage.transactionSync(fn))
		return Response.json(runScript(createSqlStorage(durableSqlDb(sql))))
	}
}

type Env = {
	SCRIPT: {
		idFromName(name: string): unknown
		get(id: unknown): { fetch(request: Request): Response | Promise<Response> }
	}
}

export default {
	fetch(request: Request, env: Env): Response | Promise<Response> {
		const name = new URL(request.url).searchParams.get("name") ?? "default"
		return env.SCRIPT.get(env.SCRIPT.idFromName(name)).fetch(request)
	},
}
