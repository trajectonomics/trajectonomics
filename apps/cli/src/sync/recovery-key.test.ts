import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { makeTempDir } from "../temp-dir"
import { capture } from "../test-support"
import { readKeys } from "./keys/keys-io"
import { startTestRelay, type TestRelay } from "./relay/test-relay"

const PASSWORD = "marble quilt fennel orbit sawdust"
const TIMEOUT_MS = 120_000

let relay: TestRelay

beforeAll(async () => {
	relay = await startTestRelay()
}, TIMEOUT_MS)

afterAll(async () => {
	await relay.stop()
})

/** The recovery key the keys file still holds, or null once a leaf removed it. */
function pendingKey(home: string): string | null {
	const keys = readKeys(home)
	if (keys === null || "body" in keys) throw new Error("expected a keys file")
	return keys.pendingRecoveryKey
}

function recoveryKeyOf(out: string): string | null {
	return (JSON.parse(out) as { recoveryKey: string | null }).recoveryKey
}

describe("the recovery key init shows (cli ADR-0095 §2)", () => {
	test(
		"stays in the keys file, is shown again by a rerun, and is removed by the first pull",
		async () => {
			const home = makeTempDir("traj-recovery-")
			const env = { TRAJ_HOME: home, DO_NOT_TRACK: "1" }
			expect((await capture(["init"], env)).code).toBe(0)
			// Only the first line of stdin is the password: the rest is ignored.
			const first = await capture(
				["sync", "init", "--relay", relay.origin, "--json"],
				env,
				undefined,
				`${PASSWORD}\nnot part of the password\n`,
			)
			expect(first.code).toBe(0)
			const shown = recoveryKeyOf(first.out)
			expect(shown).not.toBeNull()
			expect(pendingKey(home)).toBe(shown)
			const again = await capture(
				["sync", "init", "--relay", relay.origin, "--json"],
				env,
				undefined,
				`${PASSWORD}\n`,
			)
			expect(again.code).toBe(0)
			expect(recoveryKeyOf(again.out)).toBe(shown)
			expect((await capture(["sync", "status", "--json"], env)).code).toBe(0)
			expect(pendingKey(home)).toBe(shown)
			expect((await capture(["sync", "pull", "--json"], env)).code).toBe(0)
			expect(pendingKey(home)).toBeNull()
		},
		TIMEOUT_MS,
	)
})
