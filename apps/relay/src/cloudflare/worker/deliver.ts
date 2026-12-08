import type { Role } from "@trajectonomics/sync-core"
import type { OutboxRow } from "../outbox"
import { accountStub, type Env } from "./env"

/** Delivers one membership row to its account, stamped with the space's restore count and clock (relay ADR 0002, decision 6). */
export async function deliverMembership(
	env: Env,
	spaceId: string,
	row: OutboxRow,
	epoch: number,
): Promise<void> {
	await accountStub(env, row.account_id).setMembership(
		spaceId,
		row.role as Role | null,
		epoch,
		row.clock,
	)
}
