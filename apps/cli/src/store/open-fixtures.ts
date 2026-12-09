import { Database } from "bun:sqlite"
import { expect } from "bun:test"
import { join } from "node:path"
import { capture } from "../test-support"
import { schemaV1 } from "./schema-v1"
import { schemaV2 } from "./schema-v2"
import { schemaV3 } from "./schema-v3"
import { schemaV4 } from "./schema-v4"
import { schemaV5 } from "./schema-v5"
import { schemaV6 } from "./schema-v6"
import { schemaV7 } from "./schema-v7"
import { schemaV8 } from "./schema-v8"

/**
 * One builder per schema version below head, each producing what that version left on disk.
 * Adding a migration step fails the coverage test below until its predecessor gets a fixture.
 */
export const fixtures: Record<number, (home: string) => Promise<void>> = {
	// Version 0 is exactly what `traj init` leaves behind: an empty WAL database.
	0: async (home) => {
		expect((await capture(["init"], { TRAJ_HOME: home })).code).toBe(0)
	},
	// Version 1 is the five tables, the seeded entity and no correction kind yet.
	1: async (home) => {
		expect((await capture(["init"], { TRAJ_HOME: home })).code).toBe(0)
		const db = new Database(join(home, "traj.db"))
		schemaV1(db)
		db.run("PRAGMA user_version = 1")
		db.close()
	},
	// Version 2 adds the correction kind; it has no household column yet.
	2: async (home) => {
		expect((await capture(["init"], { TRAJ_HOME: home })).code).toBe(0)
		const db = new Database(join(home, "traj.db"))
		schemaV1(db)
		schemaV2(db)
		db.run("PRAGMA user_version = 2")
		db.close()
	},
	3: async (home) => {
		expect((await capture(["init"], { TRAJ_HOME: home })).code).toBe(0)
		const db = new Database(join(home, "traj.db"))
		schemaV1(db)
		schemaV2(db)
		schemaV3(db)
		db.run("PRAGMA user_version = 3")
		db.close()
	}, // Version 4 adds the tax profile; it has no notes or main plan yet (cli ADR-0071).
	4: async (home) => {
		expect((await capture(["init"], { TRAJ_HOME: home })).code).toBe(0)
		const db = new Database(join(home, "traj.db"))
		schemaV1(db)
		schemaV2(db)
		schemaV3(db)
		schemaV4(db)
		db.run("PRAGMA user_version = 4")
		db.close()
	},
	// Version 5 adds notes and the main-plan flag; it has no unstated column yet (cli ADR-0084).
	5: async (home) => {
		expect((await capture(["init"], { TRAJ_HOME: home })).code).toBe(0)
		const db = new Database(join(home, "traj.db"))
		schemaV1(db)
		schemaV2(db)
		schemaV3(db)
		schemaV4(db)
		schemaV5(db)
		db.run("PRAGMA user_version = 5")
		db.close()
	},
	// Version 6 adds the unstated column (cli ADR-0084); it has no transaction tombstone yet.
	6: async (home) => {
		expect((await capture(["init"], { TRAJ_HOME: home })).code).toBe(0)
		const db = new Database(join(home, "traj.db"))
		schemaV1(db)
		schemaV2(db)
		schemaV3(db)
		schemaV4(db)
		schemaV5(db)
		schemaV6(db)
		db.run("PRAGMA user_version = 6")
		db.close()
	},
	// Version 7 adds the transaction tombstone and the sync tables (cli ADR-0095 §3 and §7); a ledger that
	// never turned sync on has those tables empty.
	7: async (home) => {
		expect((await capture(["init"], { TRAJ_HOME: home })).code).toBe(0)
		const db = new Database(join(home, "traj.db"))
		schemaV1(db)
		schemaV2(db)
		schemaV3(db)
		schemaV4(db)
		schemaV5(db)
		schemaV6(db)
		schemaV7(db)
		db.run("PRAGMA user_version = 7")
		db.close()
	},
	// Version 8 keys the sync tables by space (cli ADR-0095 §3): version 7, then that step; a ledger that never turned sync on has them empty.
	8: async (home) => {
		await fixtures[7]?.(home)
		const db = new Database(join(home, "traj.db"))
		schemaV8(db)
		db.run("PRAGMA user_version = 8")
		db.close()
	},
}
