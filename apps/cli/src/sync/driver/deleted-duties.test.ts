import { describe, expect, test } from "bun:test"
import { fromHex, signDeletionNotice } from "@trajectonomics/sync-core"
import { readResignOwed } from "../store/resign-owed"
import { pullCycle } from "./cycle"
import { loadSpace } from "./load"
import { householdWithBob, must } from "./member-fixtures.test-support"
import { relayPack } from "./member-relay.test-support"
import { removeMember } from "./member-remove"
import { pushLeaf } from "./push"
import { depsOf } from "./session"

describe("a re-sign owed in a space its owner deleted", () => {
	test("is dropped with no relay call, and push reports no duty", async () => {
		const pack = relayPack()
		const { session, spaceId } = await householdWithBob(pack)
		// The remove lands on the relay, but its reply is lost, so the re-sign stays owed.
		const post = pack.relay.appendLog.bind(pack.relay)
		Object.assign(pack.relay, {
			appendLog: async (...args: Parameters<typeof post>) => {
				await post(...args)
				return { ok: false, code: "sync_relay_unreachable" } as const
			},
		})
		await removeMember(session, { spaceId, accountId: "bob" })
		expect(readResignOwed(session.db, spaceId)).toHaveLength(1)
		// The owner deletes the space: its log read now carries the signed notice, and a pull adopts it.
		must(await pullCycle(session))
		const loaded = must(await loadSpace(session.db, spaceId, session.keys, depsOf(session)))
		const notice = signDeletionNotice({
			spaceId: fromHex(spaceId),
			logHead: fromHex(loaded.state.logState.head),
			ed25519Seed: fromHex(session.keys.ed25519Seed),
		})
		const read = pack.relay.readLog.bind(pack.relay)
		const calls: string[] = []
		Object.assign(pack.relay, {
			readLog: async (...args: Parameters<typeof read>) => {
				const answer = await read(...args)
				return answer.ok && args[0] === spaceId
					? { ...answer, body: { ...answer.body, notice } }
					: answer
			},
			appendLog: async (id: string) => {
				calls.push(`appendLog ${id}`)
				return { ok: false, code: "sync_relay_unreachable" } as const
			},
		})
		const pushRelay = pack.relay.push.bind(pack.relay)
		Object.assign(pack.relay, {
			push: async (...args: Parameters<typeof pushRelay>) => {
				if (args[0] === spaceId) calls.push(`push ${args[0]}`)
				return pushRelay(...args)
			},
		})
		must(await pullCycle(session))
		const pushed = must(await pushLeaf(session))
		expect(pushed.duties).toEqual({ rotated: [], resigned: [], summaries: [] })
		expect(readResignOwed(session.db, spaceId)).toEqual([])
		expect(calls).toEqual([])
	}, 60_000)
})
