import { makeIdentity } from "@trajectonomics/sync-core"
import type { Captured } from "../../test-support"
import { cryptoRandom } from "../random"
import { offeredSpace, VICTIM_PASSWORD } from "./founder-testing"
import { joinSync } from "./join"
import { NO_RELAY } from "./session-testing"
import { fresh, type Probe } from "./triggers-shared.test-support"

/** The code a join raises for a space its account did not found (ADR-0095 §2). */
export type TrustRaised = "sync_space_untrusted"

/** One trigger for the trust code: a real join against a relay that offers a space another account founded. */
export function trustTriggers(probed: Probe): Record<TrustRaised, () => Promise<Captured>> {
	return {
		sync_space_untrusted: probed(async () => {
			const offered = await offeredSpace({
				accountId: "trigger-founder",
				identity: makeIdentity(cryptoRandom),
			})
			return joinSync({
				...fresh(offered.relay),
				relayOrigin: NO_RELAY,
				token: null,
				secret: { password: VICTIM_PASSWORD },
			})
		}),
	}
}
