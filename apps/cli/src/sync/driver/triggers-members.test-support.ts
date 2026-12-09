import type { Captured } from "../../test-support"
import { appendEntry } from "./member-entry"
import { bobChangeOf, epochOneOf, householdWithBob, must } from "./member-fixtures.test-support"
import { leaveSpace } from "./member-leave"
import { relayPack } from "./member-relay.test-support"
import { removeMember } from "./member-remove"
import { setRoleMember } from "./member-role"
import { householdWithUnvouchedMember } from "./member-role-fixtures.test-support"
import { resignEntry } from "./resign"
import { setSpaceSummaries } from "./space-summaries"
import { personalSpaceOf } from "./spaces"
import { device, type Probe } from "./triggers-shared.test-support"

/** The codes the membership leaves raise (cli ADR-0095 §10 and §11), each reached through a real driver call. */
export type MembersRaised =
	| "sync_no_such_member"
	| "sync_personal_space"
	| "sync_resign_refused"
	| "sync_owner_cannot_leave"
	| "sync_keys_not_vouched"
	| "sync_not_a_summary_space"

/** One real trigger for each membership code. */
export function membersTriggers(probed: Probe): Record<MembersRaised, () => Promise<Captured>> {
	return {
		sync_no_such_member: probed(async () => {
			const pack = relayPack()
			const { session, spaceId } = await householdWithBob(pack)
			return removeMember(session, { spaceId, accountId: "ghost" })
		}),
		sync_personal_space: probed(async () => {
			const pack = relayPack()
			const session = await device(pack.relay)
			const personal = personalSpaceOf(session.db)
			if (personal === null) throw new Error("the fixture has no personal space")
			return removeMember(session, { spaceId: personal, accountId: "ghost" })
		}),
		sync_keys_not_vouched: probed(async () => {
			const pack = relayPack()
			const { session, spaceId } = await householdWithUnvouchedMember(pack)
			return setRoleMember(session, { spaceId, accountId: "dave", role: "admin" })
		}),
		sync_owner_cannot_leave: probed(async () => {
			const pack = relayPack()
			const { session, spaceId } = await householdWithBob(pack)
			return leaveSpace(session, spaceId)
		}),
		sync_not_a_summary_space: probed(async () => {
			const pack = relayPack()
			const { session, spaceId } = await householdWithBob(pack)
			return setSpaceSummaries(session, { spaceId, summaries: [], none: true })
		}),
		sync_resign_refused: probed(async () => {
			const pack = relayPack()
			const { session, spaceId, bob } = await householdWithBob(pack)
			const { keys, head } = await epochOneOf(session, spaceId)
			const seeded = bobChangeOf({ pack, spaceId, keys, head, bob, id: "r1" })
			const removed = must(await appendEntry(session, spaceId, "remove", { account_id: "bob" }))
			pack.mode.refuseCause = true
			return resignEntry(session, spaceId, { n: removed.n, cutoff: seeded.seq })
		}),
	}
}
