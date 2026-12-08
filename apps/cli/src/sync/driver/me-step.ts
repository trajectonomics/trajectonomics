import type { AppError } from "../../errors"
import { relayError } from "../relay/failure"
import { isRelayRefusal } from "./fail"
import { type Feed, feed } from "./feed"
import type { Session } from "./session"

/**
 * The account's keys as the relay holds them (ADR-0095 §1 and §9): on a restored relay this device puts its
 * bundle back, and the relay's bundle is fed to the engine, which trusts it only if it verifies.
 */
export async function meStep(session: Session, f: Feed): Promise<AppError | undefined> {
	const me = await session.relay.me()
	if (!me.ok) return relayError(me)
	if (me.body.keys_held) {
		const put = await session.relay.putKeys(session.keys.bundle)
		if (!put.ok && !isRelayRefusal(put, 409, "stale-version")) return relayError(put)
	}
	if (me.body.keys !== null) await feed(f, { relay: "bundle", bundle: me.body.keys })
	return undefined
}
