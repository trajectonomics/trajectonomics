import { canonicalize, type JsonValue } from "@trajectonomics/sync-core"
import { type AppError, fail } from "../../errors"
import { relayError } from "../relay/failure"
import { isRelayRefusal } from "./fail"
import type { Session } from "./session"
import { envelopesOf } from "./wire"

/** Puts the bundle. A bundle the relay already holds is fine when it is this one (ADR-0095 §2). */
export async function putBundle(session: Session): Promise<AppError | undefined> {
	const put = await session.relay.putKeys(session.keys.bundle)
	if (put.ok) return undefined
	if (!isRelayRefusal(put, 409, "stale-version")) return relayError(put)
	const me = await session.relay.me()
	if (!me.ok) return relayError(me)
	const held = me.body.keys
	const same =
		held !== null &&
		canonicalize(held as unknown as JsonValue) ===
			canonicalize(session.keys.bundle as unknown as JsonValue)
	return same ? undefined : fail("sync_already_set_up_elsewhere")
}

/**
 * Creates the personal space. A space the relay already has is fine when its log starts with this device's
 * genesis (ADR-0095 §2); its generation is the one the relay reports.
 */
export async function createSpace(session: Session): Promise<string | null | AppError> {
	const { keys, relay } = session
	const envelopes = envelopesOf(keys.genesisEnvelopes)
	if (envelopes === undefined) return fail("sync_keys_corrupt")
	const created = await relay.createSpace(keys.genesis, envelopes)
	if (created.ok) return created.generation ?? created.body.generation
	if (!isRelayRefusal(created, 409, "space-exists")) return relayError(created)
	const log = await relay.readLog(keys.spaceId)
	if (!log.ok) return relayError(log)
	const first = log.body.entries[0]
	const same =
		first !== undefined &&
		canonicalize(first as unknown as JsonValue) ===
			canonicalize(keys.genesis as unknown as JsonValue)
	return same ? log.generation : fail("sync_already_set_up_elsewhere")
}
