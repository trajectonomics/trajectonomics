import { describe, expect, it } from "bun:test"
import {
	ADMIN,
	add,
	EMERGENCY,
	entry,
	genesis,
	KEYS,
	OTHER_SPACE,
	OWNER,
	SPACE,
	WRITER_A,
} from "./sync-fixtures"
import { type MeSpace, projectSyncSpace } from "./sync-spaces"

const ME: MeSpace = { space_id: SPACE, role: "owner" }

/** Each log a replay refuses, by what is wrong with it. A refused log shows no members, never a guess. */
const REFUSED: Record<string, unknown[]> = {
	"no genesis first": [add(0, WRITER_A, "writer")],
	"a gap in n": [genesis(), add(2, WRITER_A, "writer")],
	"a second genesis": [
		genesis(),
		entry(1, "genesis", OWNER, { account_id: OWNER, public_keys: KEYS }),
	],
	"an entry from another space": [
		genesis(),
		entry(1, "add", OWNER, { account_id: WRITER_A, role: "writer" }, OTHER_SPACE),
	],
	"an unknown kind": [genesis(), entry(1, "promote", OWNER, { account_id: WRITER_A })],
	"an owner role granted by add": [genesis(), add(1, WRITER_A, "owner")],
	"an add of a member already there": [genesis(), add(1, OWNER, "writer")],
	"a remove of an account not in the space": [
		genesis(),
		entry(1, "remove", OWNER, { account_id: WRITER_A }),
	],
	"a set-role on the owner": [
		genesis(),
		entry(1, "set-role", OWNER, { account_id: OWNER, role: "admin" }),
	],
	"a remove of the owner": [genesis(), entry(1, "remove", OWNER, { account_id: OWNER })],
	"a leave by the owner": [genesis(), entry(1, "leave", OWNER, {})],
	"a transfer to an emergency contact": [
		genesis(),
		add(1, EMERGENCY, "emergency"),
		entry(2, "transfer", OWNER, { account_id: EMERGENCY }),
	],
	"a transfer to the owner": [genesis(), entry(1, "transfer", OWNER, { account_id: OWNER })],
	"a transfer to an account not in the space": [
		genesis(),
		entry(1, "transfer", OWNER, { account_id: ADMIN }),
	],
	"an entry that is not a record": [genesis(), "not an entry"],
	"an entry with no author": [
		genesis(),
		entry(1, "add", "", { account_id: WRITER_A, role: "writer" }),
	],
	"a body that is not a record": [
		genesis(),
		{ ...(entry(1, "rotate", OWNER, {}) as object), body: "x" },
	],
}

describe("projectSyncSpace refuses a log that does not replay", () => {
	it.each(Object.entries(REFUSED))("%s", (_why, log) => {
		const space = projectSyncSpace(ME, log, false)
		expect({ readable: space.readable, members: space.members }).toEqual({
			readable: false,
			members: [],
		})
	})
})
