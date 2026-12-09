import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { fromHex, signDeletionNotice } from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { must } from "../../store/testing"
import { readKeys } from "../keys/keys-io"
import type { RelayClient } from "../relay/client"
import type { TestRelay } from "../relay/test-relay"
import { readSpace } from "../store/tables"
import { pullCycle } from "./cycle"
import { reportUntoldDeleted } from "./deleted-told"
import { initSync } from "./init"
import { loadEngine } from "./load"
import { ambientOf, PASSWORD, startRelayClient } from "./relay-testing"
import { depsOf, sessionOf } from "./session"
import { freshHome } from "./session-testing"

/** Argon2 wraps and unwraps the account's keys, so a test that turns sync on takes several seconds. */
const TIMEOUT_MS = 120_000

let relay: TestRelay
let client: RelayClient

beforeEach(async () => {
	const started = await startRelayClient()
	relay = started.relay
	client = started.client
})

afterEach(async () => {
	await relay.stop()
})

describe("the owner deletes the space", () => {
	test(
		"a pull accepts the notice, stores the deletion, and a later pull calls no relay",
		async () => {
			const home = freshHome()
			const ambient = ambientOf(home, client)
			must(
				await initSync({
					...ambient,
					relayOrigin: relay.origin,
					token: null,
					password: PASSWORD,
				}),
			)
			const keys = readKeys(home)
			if (keys === null || isAppError(keys)) throw new Error("the home has no keys file")
			const session = sessionOf(ambient, keys)
			const loaded = must(await loadEngine(session.db, session.keys, depsOf(session)))
			const notice = signDeletionNotice({
				spaceId: fromHex(loaded.state.spaceId),
				logHead: fromHex(loaded.state.logState.head),
				ed25519Seed: fromHex(keys.ed25519Seed),
			})
			const deleted = await fetch(`${relay.origin}/v1/spaces/${loaded.state.spaceId}`, {
				method: "DELETE",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ notice }),
			})
			expect(deleted.status).toBe(200)
			must(await pullCycle(session))
			expect(must(await reportUntoldDeleted(session))).toEqual([loaded.state.spaceId])
			expect(readSpace(session.db, loaded.state.spaceId)?.meta.deleted).toBe(true)
			await relay.stop()
			must(await pullCycle(session))
			expect(must(await reportUntoldDeleted(session))).toEqual([])
		},
		TIMEOUT_MS,
	)
})
