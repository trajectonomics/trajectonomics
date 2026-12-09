import { Database } from "bun:sqlite"
import { writeFileSync } from "node:fs"
import { join } from "node:path"
import { ledgerHome } from "../../store/testing"
import type { Captured } from "../../test-support"
import { ensureDailyCopy } from "./copy"
import { pullCycle } from "./cycle"
import { pushLeaf } from "./push"
import { emptyRelay } from "./relay-stubs-testing"
import type { Session } from "./session"
import { makeKeys, otherWriterAddsAccount } from "./session-testing"
import { type KeyRaised, keyTriggers } from "./triggers-keys.test-support"
import { type MembersRaised, membersTriggers } from "./triggers-members.test-support"
import { type SharingRaised, shareTriggers } from "./triggers-share.test-support"
import { device, fresh, NOW, type Probe } from "./triggers-shared.test-support"
import { type TrustRaised, trustTriggers } from "./triggers-trust.test-support"

/** The codes the driver raises on the pull path. */
type PullRaised = "sync_not_set_up" | "sync_busy" | "sync_push_conflict" | "sync_copy_failed"

/** The codes the driver raises: each one's trigger reaches it through the real path (ADR-0095 §1 to §10). */
export type DriverRaised = KeyRaised | TrustRaised | SharingRaised | MembersRaised | PullRaised

/** One trigger per driver code: a real driver call that fails the way the code describes. */
export function driverTriggers(probed: Probe): Record<DriverRaised, () => Promise<Captured>> {
	return {
		...keyTriggers(probed),
		...trustTriggers(probed),
		...shareTriggers(probed),
		...membersTriggers(probed),
		sync_not_set_up: probed(async () => {
			const session = {
				...fresh(emptyRelay()),
				keys: await makeKeys("local"),
			}
			return pullCycle(session)
		}),
		sync_busy: probed(async () => {
			const session = await device(emptyRelay())
			let written = 0
			const hooked: Session = {
				...session,
				hooks: {
					beforeCommit: () => {
						written += 1
						otherWriterAddsAccount(session.home, `Account ${written}`)
					},
				},
			}
			return pullCycle(hooked)
		}),
		sync_push_conflict: probed(async () => {
			const session = await device(
				emptyRelay({
					push: async () => ({
						ok: false,
						code: "sync_relay_refused",
						status: 409,
						error: "stale",
						detail: { stale: [] },
					}),
				}),
			)
			otherWriterAddsAccount(session.home, "Savings")
			return pushLeaf(session)
		}),
		sync_copy_failed: probed(async () => {
			const home = ledgerHome()
			writeFileSync(join(home, "sync"), "not a directory")
			return ensureDailyCopy(home, new Database(join(home, "traj.db")), NOW())
		}),
	}
}
