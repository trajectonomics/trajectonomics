import type { Captured } from "../../test-support"
import { inviteTriggers } from "./triggers-share-invite.test-support"
import { joinTriggers } from "./triggers-share-join.test-support"
import { requestTriggers } from "./triggers-share-request.test-support"
import type { Probe } from "./triggers-shared.test-support"

/** The codes the sharing leaves raise (ADR 0010, decisions 2 to 7), each reached through a real driver call. */
export type SharingRaised =
	| "sync_already_in_household"
	| "sync_bad_name"
	| "sync_code_mismatch"
	| "sync_entry_refused"
	| "sync_invite_expired"
	| "sync_join_unknown"
	| "sync_link_invalid"
	| "sync_missing_epoch_key"
	| "sync_no_such_space"
	| "sync_not_admitted"
	| "sync_not_allowed"
	| "sync_relay_mismatch"
	| "sync_request_invalid"
	| "sync_request_unknown"
	| "sync_space_deleted"
	| "sync_space_unreadable"

/** One real trigger for each sharing code, from the three groups that raise them: the invite, the request, and the join. */
export function shareTriggers(probed: Probe): Record<SharingRaised, () => Promise<Captured>> {
	return { ...inviteTriggers(probed), ...requestTriggers(probed), ...joinTriggers(probed) }
}
