import { describe, expect, it } from "bun:test"
import {
	ADMIN,
	add,
	EMERGENCY,
	entry,
	genesis,
	KEYS,
	OWNER,
	READER,
	SPACE,
	WRITER_A,
	WRITER_B,
} from "./sync-fixtures"
import { type MeSpace, projectSyncSpace, unreadableSyncSpace } from "./sync-spaces"

const ME: MeSpace = { space_id: SPACE, role: "owner" }

/** Each member as `account:role`, so one assertion reads the whole list. */
function rowsOf(log: readonly unknown[]): string[] {
	return projectSyncSpace(ME, log, false).members.map((m) => `${m.accountId}:${m.role}`)
}

describe("projectSyncSpace", () => {
	it("reads a genesis as one owner, and keeps the caller's role and the deleted flag", () => {
		expect(projectSyncSpace(ME, [genesis()], false)).toEqual({
			spaceId: SPACE,
			role: "owner",
			deleted: false,
			readable: true,
			members: [{ accountId: OWNER, role: "owner" }],
		})
	})

	it("lists the owner first, then each role in order, then account ids in order", () => {
		const log = [
			genesis(),
			add(1, READER, "reader"),
			add(2, WRITER_B, "writer"),
			add(3, EMERGENCY, "emergency"),
			add(4, ADMIN, "admin"),
			add(5, WRITER_A, "writer"),
		]
		expect(rowsOf(log)).toEqual([
			`${OWNER}:owner`,
			`${ADMIN}:admin`,
			`${WRITER_A}:writer`,
			`${WRITER_B}:writer`,
			`${READER}:reader`,
			`${EMERGENCY}:emergency`,
		])
	})

	it("moves a member to the role a set-role names", () => {
		const log = [
			genesis(),
			add(1, WRITER_A, "writer"),
			entry(2, "set-role", OWNER, { account_id: WRITER_A, role: "reader" }),
		]
		expect(rowsOf(log)).toEqual([`${OWNER}:owner`, `${WRITER_A}:reader`])
	})

	it("takes a removed member out of the list", () => {
		const log = [
			genesis(),
			add(1, WRITER_A, "writer"),
			entry(2, "remove", OWNER, { account_id: WRITER_A }),
		]
		expect(rowsOf(log)).toEqual([`${OWNER}:owner`])
	})

	it("takes the author out on a leave, and lets that account be added again", () => {
		const log = [
			genesis(),
			add(1, WRITER_A, "writer"),
			entry(2, "leave", WRITER_A, {}),
			add(3, WRITER_A, "reader"),
		]
		expect(rowsOf(log)).toEqual([`${OWNER}:owner`, `${WRITER_A}:reader`])
	})

	it("makes the transfer's target the owner, and the old owner an admin", () => {
		const log = [
			genesis(),
			add(1, ADMIN, "admin"),
			entry(2, "transfer", OWNER, { account_id: ADMIN }),
		]
		expect(rowsOf(log)).toEqual([`${ADMIN}:owner`, `${OWNER}:admin`])
	})

	it("keeps the members through a rotate and a key-change, and never copies their keys out", () => {
		const log = [
			genesis(),
			add(1, WRITER_A, "writer"),
			entry(2, "rotate", OWNER, {}),
			entry(3, "key-change", OWNER, { account_id: WRITER_A, public_keys: KEYS }),
		]
		const text = JSON.stringify(projectSyncSpace(ME, log, false))
		expect(rowsOf(log)).toEqual([`${OWNER}:owner`, `${WRITER_A}:writer`])
		for (const word of ["public_keys", "ed25519", "x25519", "envelopes", "signature"]) {
			expect(text).not.toContain(word)
		}
	})

	it("reads a deleted space's log as its members, with the deleted flag set", () => {
		expect(projectSyncSpace(ME, [genesis()], true)).toMatchObject({
			deleted: true,
			readable: true,
			members: [{ accountId: OWNER, role: "owner" }],
		})
	})

	it("gives an empty log no members, and says so", () => {
		expect(projectSyncSpace(ME, [], false)).toEqual({
			spaceId: SPACE,
			role: "owner",
			deleted: false,
			readable: false,
			members: [],
		})
	})

	it("shows an unreadable space as the caller's own row, with no members", () => {
		expect(unreadableSyncSpace(ME, true)).toEqual({
			spaceId: SPACE,
			role: "owner",
			deleted: true,
			readable: false,
			members: [],
		})
	})
})
