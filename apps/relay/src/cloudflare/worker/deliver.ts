import type { Role } from "@trajectonomics/sync-core"
import type { OutboxRow } from "../outbox"
import { accountStub, type Env } from "./env"

/** The restore count a space delivers with its membership (relay ADR 0002, decision 6). The restore PR raises it. */
export function epochOf(_spaceId: string): number {
	return 0
}

/** Delivers one membership row to its account, stamped with the space's restore count and clock. */
export async function deliverMembership(env: Env, spaceId: string, row: OutboxRow): Promise<void> {
	await accountStub(env, row.account_id).setMembership(
		spaceId,
		row.role as Role | null,
		epochOf(spaceId),
		row.clock,
	)
}
