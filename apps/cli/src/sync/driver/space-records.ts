import type { JsonValue } from "@trajectonomics/sync-core"
import { type AppError, isAppError } from "../../errors"
import { pushLeaf } from "./push"
import type { Session } from "./session"
import { type Edit, editSpace } from "./shared"
import type { CreateInput } from "./space-create"

/** What `recordSpace` writes: the new space, its genesis hash, the names given, and the personal space that records it. */
export type SpaceRecord = {
	readonly personal: string
	readonly spaceId: string
	readonly genesis: string
	readonly input: CreateInput
	readonly name: string
	readonly myName: string
}

/**
 * Writes a new space's own records (`sync.space`, and this account's `sync.card`) and the personal space's `sync.joined`,
 * then pushes them. Nothing reaches the relay before that push (ADR 0010, decision 6).
 */
export async function recordSpace(
	session: Session,
	record: SpaceRecord,
): Promise<AppError | undefined> {
	const accountId = session.keys.accountId
	const written = await editSpace(session, record.spaceId, [
		...spaceEdits(record.input.kind, record.name, record.input.summaries),
		{ type: "sync.card", id: accountId, field: "name", value: record.myName },
	])
	if (isAppError(written)) return written
	const joined = await editSpace(session, record.personal, [
		{ type: "sync.joined", id: record.spaceId, field: "genesis", value: record.genesis },
		{ type: "sync.joined", id: record.spaceId, field: "inviter", value: accountId },
		{ type: "sync.joined", id: record.spaceId, field: "kind", value: record.input.kind },
	])
	if (isAppError(joined)) return joined
	const pushed = await pushLeaf(session)
	return isAppError(pushed) ? pushed : undefined
}

/** The `sync.space` record of a new space, for its kind: a summary names its types, a household names none (ADR 0010, decision 6). */
function spaceEdits(
	kind: "household" | "summary",
	name: string,
	summaries: readonly string[],
): readonly Edit[] {
	const edits: Edit[] = [
		{ type: "sync.space", id: "space", field: "name", value: name },
		{ type: "sync.space", id: "space", field: "kind", value: kind },
	]
	if (kind === "summary") {
		const list: JsonValue = [...summaries]
		edits.push({ type: "sync.space", id: "space", field: "summaries", value: list })
	}
	return edits
}
