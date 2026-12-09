import { toBase64url } from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import type { Captured } from "../../test-support"
import { cryptoRandom } from "../random"
import { readDevice, readSpace, writeDevice, writeSpace } from "../store/tables"
import { admitRequest } from "./admit"
import { inviteTo } from "./invite-create"
import { emptyRelay } from "./relay-stubs-testing"
import { ownedRelay } from "./share-fixtures.test-support"
import { editSpace } from "./shared"
import { createSpace } from "./space-create"
import { personalSpaceOf } from "./spaces"
import { device, type Probe } from "./triggers-shared.test-support"

/** The codes the space and invite side of the sharing leaves raise (ADR 0010, decisions 4 and 6). */
type InviteRaised =
	| "sync_already_in_household"
	| "sync_bad_name"
	| "sync_invite_expired"
	| "sync_no_such_space"
	| "sync_not_allowed"
	| "sync_request_unknown"
	| "sync_space_deleted"

/** One real trigger for each code in `InviteRaised`, through the driver call that raises it. */
export function inviteTriggers(probed: Probe): Record<InviteRaised, () => Promise<Captured>> {
	return {
		sync_already_in_household: probed(async () => {
			const session = await device(emptyRelay())
			const current = readDevice(session.db)
			if (current === null) throw new Error("the fixture has no sync device row")
			writeDevice(session.db, { ...current, ledgerSpace: "ab".repeat(16) })
			return createSpace(session, { kind: "household", name: "Home", myName: "Me", summaries: [] })
		}),
		sync_bad_name: probed(async () =>
			createSpace(await device(emptyRelay()), {
				kind: "summary",
				name: "Plan",
				myName: "  ",
				summaries: [],
			}),
		),
		sync_invite_expired: probed(async () => {
			const session = await device(emptyRelay())
			const personal = personalSpaceOf(session.db)
			if (personal === null) throw new Error("the fixture has no personal space")
			const inviteId = "cd".repeat(16)
			const written = await editSpace(session, personal, [
				{ type: "sync.invite", id: inviteId, field: "space_id", value: "ab".repeat(16) },
				{
					type: "sync.invite",
					id: inviteId,
					field: "secret",
					value: toBase64url(cryptoRandom(32)),
				},
				{ type: "sync.invite", id: inviteId, field: "role", value: "reader" },
				{ type: "sync.invite", id: inviteId, field: "history", value: "all" },
				{
					type: "sync.invite",
					id: inviteId,
					field: "expires_at",
					value: Date.parse("2026-01-01T00:00:00.000Z"),
				},
			])
			if (written !== undefined) throw new Error("the fixture's invite record did not write")
			return admitRequest(session, { inviteId, code: "0" })
		}),
		sync_no_such_space: probed(async () =>
			inviteTo(await device(emptyRelay()), { spaceId: "cd".repeat(16) }),
		),
		sync_not_allowed: probed(async () => {
			const session = await device(emptyRelay())
			const personal = personalSpaceOf(session.db)
			if (personal === null) throw new Error("the fixture has no personal space")
			return inviteTo(session, { spaceId: personal })
		}),
		sync_request_unknown: probed(async () =>
			admitRequest(await device(emptyRelay()), { inviteId: "cd".repeat(16), code: "0" }),
		),
		sync_space_deleted: probed(async () => {
			const session = await device(ownedRelay())
			const made = await createSpace(session, {
				kind: "summary",
				name: "Plan",
				myName: "Me",
				summaries: [],
			})
			if (isAppError(made)) throw new Error("the fixture's summary did not found")
			const row = readSpace(session.db, made.spaceId)
			if (row === null) throw new Error("the fixture's summary has no sync state")
			writeSpace(session.db, { ...row, meta: { ...row.meta, deleted: true } })
			return inviteTo(session, { spaceId: made.spaceId })
		}),
	}
}
