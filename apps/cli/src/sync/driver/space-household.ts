import { type AppError, isAppError } from "../../errors"
import { moveLedger } from "./ledger-move"
import { pushLeaf } from "./push"
import type { Session } from "./session"
import { editSpace } from "./shared"

/**
 * A household's ledger (ADR 0010, decision 7): its rows are copied into the household and pushed, the household is seeded
 * with the `sync.seed` marker and pushed, and only then does the personal space's `sync.ledger` pointer name it.
 */
export async function moveHousehold(
	session: Session,
	personal: string,
	spaceId: string,
	genesis: string,
): Promise<AppError | undefined> {
	moveLedger(session.db, personal, spaceId, { copy: true })
	const pushed = await pushLeaf(session)
	if (isAppError(pushed)) return pushed
	const seeded = await editSpace(session, spaceId, [
		{ type: "sync.seed", id: spaceId, field: "complete", value: true },
	])
	if (isAppError(seeded)) return seeded
	const seededPushed = await pushLeaf(session)
	if (isAppError(seededPushed)) return seededPushed
	const pointer = await editSpace(session, personal, [
		{ type: "sync.ledger", id: "ledger", field: "space_id", value: spaceId },
		{ type: "sync.ledger", id: "ledger", field: "genesis", value: genesis },
	])
	if (isAppError(pointer)) return pointer
	const finished = await pushLeaf(session)
	return isAppError(finished) ? finished : undefined
}
