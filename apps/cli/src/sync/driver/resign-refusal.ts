import { isAdministrator, memberOf, type PushAccepted, toHex } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import type { RelayReply } from "../relay/transport"
import { loadSpace } from "./load"
import type { Progress } from "./resign-prepare"
import type { SealedChange } from "./resign-seal"
import { depsOf, type Session } from "./session"

type PushReply = RelayReply<PushAccepted>

/** The `problem` word a refused push names in its detail, or null when it names none. */
export function problemOf(reply: PushReply): string | null {
	const problem = detailOf(reply)?.["problem"]
	return typeof problem === "string" ? problem : null
}

function detailOf(reply: PushReply): Readonly<Record<string, unknown>> | undefined {
	if (reply.ok || reply.code !== "sync_relay_refused") return undefined
	const detail: unknown = reply.detail
	if (typeof detail !== "object" || detail === null) return undefined
	return detail as Readonly<Record<string, unknown>>
}

function indexOf(reply: PushReply): number | null {
	const index = detailOf(reply)?.["index"]
	return typeof index === "number" && Number.isSafeInteger(index) ? index : null
}

/**
 * A push the relay refused for its cause: drops the named change and resends the batch without it, unless this
 * account no longer administers the space, when `progress.rest` counts the change and all after it unreadable.
 */
export async function causeRefused(
	session: Session,
	spaceId: string,
	batch: readonly SealedChange[],
	reply: PushReply,
	progress: Progress,
	later: number,
): Promise<readonly SealedChange[] | "demoted" | AppError> {
	const index = indexOf(reply)
	const refused = index === null ? undefined : batch[index]
	if (index === null || refused === undefined) return fail("sync_resign_refused")
	const admin = await administersNow(session, spaceId)
	if (isAppError(admin)) return admin
	if (!admin) {
		progress.rest = batch.length - index + later
		return "demoted"
	}
	progress.dead.add(toHex(refused.push.blind_id))
	return batch.filter((_, at) => at !== index)
}

async function administersNow(session: Session, spaceId: string): Promise<boolean | AppError> {
	const loaded = await loadSpace(session.db, spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	const role = memberOf(loaded.state.logState, session.keys.accountId)?.role
	return role !== undefined && isAdministrator(role)
}
