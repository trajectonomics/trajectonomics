import { entryHash, formatInviteLink, toBase64url } from "@trajectonomics/sync-core"
import type { Captured } from "../../test-support"
import { cryptoRandom } from "../random"
import { refused } from "../relay/reply"
import { writeJoin } from "../store/joins"
import { acceptSpace } from "./accept"
import { invitedLog } from "./invited-log.test-support"
import { askToJoin } from "./join-space"
import { emptyRelay, stubRelay } from "./relay-stubs-testing"
import { device, NOW, type Probe } from "./triggers-shared.test-support"

/** The codes the join side of the sharing leaves raise (ADR 0010, decisions 2 and 7). */
type JoinRaised =
	| "sync_join_unknown"
	| "sync_link_invalid"
	| "sync_missing_epoch_key"
	| "sync_not_admitted"
	| "sync_relay_mismatch"
	| "sync_space_unreadable"

/** One real trigger for each code in `JoinRaised`, through the driver call that raises it. */
export function joinTriggers(probed: Probe): Record<JoinRaised, () => Promise<Captured>> {
	return {
		sync_join_unknown: probed(async () =>
			acceptSpace(await device(emptyRelay()), { spaceId: "ab".repeat(16), code: "0" }),
		),
		sync_link_invalid: probed(async () =>
			askToJoin(await device(emptyRelay()), { link: "not a link", myName: "Ann" }),
		),
		sync_missing_epoch_key: probed(async () => {
			const session = await device(emptyRelay())
			const fixture = await invitedLog(session, { secondEpoch: true, withholdEpoch: 2 })
			writeJoin(session.db, {
				spaceId: fixture.spaceId,
				inviteId: "ef".repeat(16),
				genesis: toBase64url(entryHash(fixture.genesis)),
				inviter: "inviter",
				requestedAt: NOW(),
			})
			return acceptSpace(
				{ ...session, relay: fixture.relay },
				{ spaceId: fixture.spaceId, code: fixture.inviterCode },
			)
		}),
		sync_not_admitted: probed(async () => {
			const session = await device(
				stubRelay({ readLog: async () => refused(404, "not-found", null) }),
			)
			writeJoin(session.db, {
				spaceId: "ab".repeat(16),
				inviteId: "ef".repeat(16),
				genesis: toBase64url(cryptoRandom(32)),
				inviter: "inviter",
				requestedAt: NOW(),
			})
			return acceptSpace(session, { spaceId: "ab".repeat(16), code: "0" })
		}),
		sync_relay_mismatch: probed(async () => {
			const link = formatInviteLink({
				spaceId: "ab".repeat(16),
				genesisHash: cryptoRandom(32),
				inviter: "inviter",
				secret: cryptoRandom(32),
				relay: "https://elsewhere.example",
			})
			return askToJoin(await device(emptyRelay()), { link, myName: "Ann" })
		}),
		sync_space_unreadable: probed(async () => {
			const session = await device(emptyRelay())
			const fixture = await invitedLog(session)
			writeJoin(session.db, {
				spaceId: fixture.spaceId,
				inviteId: "ef".repeat(16),
				genesis: toBase64url(entryHash(fixture.genesis)),
				inviter: "inviter",
				requestedAt: NOW(),
			})
			return acceptSpace(
				{ ...session, relay: fixture.relay },
				{ spaceId: fixture.spaceId, code: fixture.inviterCode },
			)
		}),
	}
}
