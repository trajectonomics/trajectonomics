import type { Captured } from "../../test-support"
import { admitRequest } from "./admit"
import {
	inviteeRequest,
	ownRequest,
	summaryWithInvite,
} from "./share-request-fixtures.test-support"
import type { Probe } from "./triggers-shared.test-support"

/** The codes the request side of the sharing leaves raise (ADR 0010, decision 3; ADR 0004, decision 5). */
type RequestRaised = "sync_code_mismatch" | "sync_entry_refused" | "sync_request_invalid"

/** One real trigger for each code in `RequestRaised`, through the driver call that raises it. */
export function requestTriggers(probed: Probe): Record<RequestRaised, () => Promise<Captured>> {
	return {
		sync_code_mismatch: probed(async () => {
			const { session, inviteId } = await summaryWithInvite(({ secret, spaceId }) =>
				inviteeRequest(secret, spaceId),
			)
			return admitRequest(session, { inviteId, code: "not-the-code" })
		}),
		sync_entry_refused: probed(async () => {
			let code = ""
			const { session, inviteId } = await summaryWithInvite(
				({ session: current, secret, spaceId }) => {
					const own = ownRequest(current, secret, spaceId)
					code = own.code
					return own.request
				},
			)
			return admitRequest(session, { inviteId, code })
		}),
		sync_request_invalid: probed(async () => {
			const { session, inviteId } = await summaryWithInvite(() => ({
				account_id: "mallory",
				public_keys: { x25519: "11".repeat(32), ed25519: "22".repeat(32) },
				mac: "AAAA",
				card: "AAAA",
				received_at: 1,
			}))
			return admitRequest(session, { inviteId, code: "0" })
		}),
	}
}
