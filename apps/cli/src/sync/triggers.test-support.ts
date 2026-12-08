import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { encodeRecoveryKey } from "@trajectonomics/sync-core"
import { z } from "zod"
import { defineCommand, defineGroup } from "../command"
import { isAppError } from "../errors"
import { makeTempDir } from "../temp-dir"
import { type Captured, capture } from "../test-support"
import type { SyncRaised } from "./error-codes"
import { type AccountKeys, createAccountKeys } from "./keys/account-keys"
import { readKeys } from "./keys/keys-io"
import { checkNewBundle } from "./keys/self-check"
import { unlockWithPassword, unlockWithRecovery } from "./keys/unlock"
import { cryptoRandom } from "./random"
import { type RelayClient, relayClient } from "./relay/client"
import { relayError } from "./relay/failure"
import { parseRelayOrigin } from "./relay/origin"

const ACCOUNT = "trigger-account"
const PASSWORD = "Ocelot-Harbor-Quill-9162"
const OTHER_PASSWORD = "Lantern-Quartz-Meadow-Violet-2719"

/** A probe command that returns one sync failure, so the envelope and the exit code come from `run()`. */
function probed(path: () => Promise<unknown>): () => Promise<Captured> {
	return async () => {
		const outcome = await path()
		if (!isAppError(outcome)) throw new Error("the sync path did not fail")
		const probe = defineCommand({
			name: "probe",
			summary: "Return a sync failure",
			positionals: [],
			input: z.strictObject({}),
			output: z.null(),
			examples: [],
			errorCodes: [],
			run: () => outcome,
		})
		const root = defineGroup({ name: "openretire", summary: "probe tree", children: [probe] })
		return capture(["probe", "--json"], {}, root)
	}
}

/** One account's keys, made once for every trigger that unlocks a bundle. */
let account: Promise<AccountKeys> | undefined

function accountKeys(): Promise<AccountKeys> {
	account ??= createAccountKeys({
		password: PASSWORD,
		accountId: ACCOUNT,
		random: cryptoRandom,
	}).then((keys) => {
		if (isAppError(keys)) throw new Error("the trigger's account keys did not make")
		return keys
	})
	return account
}

/** A relay client whose every request is answered with one status, through the real client and transport. */
function refusingRelay(status: number): RelayClient {
	const answer = async () => new Response(JSON.stringify({ error: "unauthorized" }), { status })
	return relayClient({ origin: "http://127.0.0.1:1", fetcher: answer as unknown as typeof fetch })
}

/** An origin nothing listens on: its port was free a moment ago, and no relay has taken it since. */
async function closedOrigin(): Promise<string> {
	const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("") })
	const origin = `http://127.0.0.1:${server.port}`
	await server.stop(true)
	return origin
}

/** One real trigger for every code the sync modules raise, so the contract test reaches each through `run()`. */
export const syncTriggers: Record<SyncRaised, () => Promise<Captured>> = {
	sync_keys_corrupt: probed(async () => {
		const home = makeTempDir("traj-sync-trigger-")
		mkdirSync(join(home, "sync"), { recursive: true })
		writeFileSync(join(home, "sync", "keys.json"), "{}")
		return readKeys(home)
	}),
	sync_password_weak: probed(() =>
		createAccountKeys({ password: "password1234", accountId: ACCOUNT, random: cryptoRandom }),
	),
	sync_password_wrong: probed(async () =>
		unlockWithPassword((await accountKeys()).bundle, OTHER_PASSWORD, ACCOUNT, 1),
	),
	sync_recovery_wrong: probed(async () => {
		const typed = encodeRecoveryKey(cryptoRandom(32))
		return unlockWithRecovery((await accountKeys()).bundle, typed, ACCOUNT, 1)
	}),
	sync_self_check_failed: probed(async () => {
		const keys = await accountKeys()
		const other = cryptoRandom(32)
		return checkNewBundle({
			bundle: keys.bundle,
			ark: keys.ark,
			identity: keys.identity,
			password: PASSWORD,
			accountId: ACCOUNT,
			recoveryKey: other,
			recoveryText: encodeRecoveryKey(other),
		})
	}),
	sync_bad_relay_url: probed(async () => parseRelayOrigin("http://relay.example.com")),
	sync_relay_unreachable: probed(async () => {
		const reply = await relayClient({ origin: await closedOrigin() }).me()
		return reply.ok ? undefined : relayError(reply)
	}),
	sync_relay_refused: probed(async () => {
		const reply = await refusingRelay(401).me()
		return reply.ok ? undefined : relayError(reply)
	}),
}
