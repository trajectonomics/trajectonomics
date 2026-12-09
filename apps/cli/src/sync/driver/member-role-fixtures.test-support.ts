import { authorEntry, makeIdentity, toHex } from "@trajectonomics/sync-core"
import { cryptoRandom } from "../random"
import { pullCycle } from "./cycle"
import { type Loaded, loadSpace } from "./load"
import { appendEntry } from "./member-entry"
import { householdWithBob, must } from "./member-fixtures.test-support"
import type { RelayPack } from "./member-relay.test-support"
import { depsOf, type Session } from "./session"

/**
 * A household where `dave` was added by `cy`, an admin this device's owner made, so the owner never vouched for
 * `dave`'s keys (`vouchedBy` is `cy`, not the owner).
 */
export async function householdWithUnvouchedMember(
	pack: RelayPack,
): Promise<{ readonly session: Session; readonly spaceId: string }> {
	const fixture = await householdWithBob(pack)
	const { session, spaceId } = fixture
	const cy = makeIdentity(cryptoRandom)
	must(
		await appendEntry(session, spaceId, "add", {
			account_id: "cy",
			public_keys: { x25519: toHex(cy.x25519Public), ed25519: toHex(cy.ed25519Public) },
			role: "admin",
			history: "all",
		}),
	)
	const loaded = must(await loadSpace(session.db, spaceId, session.keys, depsOf(session))) as Loaded
	const dave = makeIdentity(cryptoRandom)
	const authored = await authorEntry({
		state: loaded.state.logState,
		author: { accountId: "cy", signingSeed: cy.ed25519Seed },
		kind: "add",
		body: {
			account_id: "dave",
			public_keys: { x25519: toHex(dave.x25519Public), ed25519: toHex(dave.ed25519Public) },
			role: "writer",
			history: "all",
		},
		epochKeys: loaded.state.keys,
		random: cryptoRandom,
	})
	if (!authored.ok) throw new Error("the fixture add by the admin was refused")
	const posted = await session.relay.appendLog(spaceId, authored.entry, authored.envelopes)
	if (!posted.ok) throw new Error("the fixture admin add did not post")
	must(await pullCycle(session))
	return { session, spaceId }
}
