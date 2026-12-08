import { rmSync } from "node:fs"
import type { Captured } from "../../test-support"
import { keysPath } from "../keys/keys-file"
import { cryptoRandom } from "../random"
import { initSync } from "./init"
import { joinSync } from "./join"
import { emptyRelay } from "./relay-stubs-testing"
import { NO_RELAY, otherWriterAddsAccount } from "./session-testing"
import {
	device,
	fresh,
	NOW,
	ownedSpaceRelay,
	PASSWORD,
	type Probe,
	restoringRelay,
} from "./triggers-shared.test-support"

/** The codes a keys file or a join refusal raises. */
export type KeyRaised =
	| "sync_already_set_up"
	| "sync_already_set_up_elsewhere"
	| "sync_join_needs_empty_ledger"
	| "sync_no_account"
	| "sync_relay_restoring"
	| "sync_keys_missing"

/** One trigger per key or join code: a real driver call that refuses the way the code describes. */
export function keyTriggers(probed: Probe): Record<KeyRaised, () => Promise<Captured>> {
	return {
		sync_already_set_up: probed(async () => {
			const session = await device(emptyRelay())
			return joinSync({
				home: session.home,
				db: session.db,
				relay: session.relay,
				now: NOW,
				random: cryptoRandom,
				relayOrigin: NO_RELAY,
				token: null,
				secret: { password: PASSWORD },
			})
		}),
		sync_already_set_up_elsewhere: probed(async () =>
			initSync({
				...fresh(ownedSpaceRelay()),
				relayOrigin: NO_RELAY,
				token: null,
				password: PASSWORD,
			}),
		),
		sync_join_needs_empty_ledger: probed(async () => {
			const input = fresh(emptyRelay())
			otherWriterAddsAccount(input.home, "Savings")
			return joinSync({
				...input,
				relayOrigin: NO_RELAY,
				token: null,
				secret: { password: PASSWORD },
			})
		}),
		sync_no_account: probed(async () =>
			joinSync({
				...fresh(emptyRelay()),
				relayOrigin: NO_RELAY,
				token: null,
				secret: { password: PASSWORD },
			}),
		),
		sync_relay_restoring: probed(async () =>
			joinSync({
				...fresh(restoringRelay()),
				relayOrigin: NO_RELAY,
				token: null,
				secret: { password: PASSWORD },
			}),
		),
		sync_keys_missing: probed(async () => {
			const session = await device(emptyRelay())
			rmSync(keysPath(session.home))
			return initSync({
				home: session.home,
				db: session.db,
				relay: session.relay,
				now: NOW,
				random: cryptoRandom,
				relayOrigin: NO_RELAY,
				token: null,
				password: PASSWORD,
			})
		}),
	}
}
