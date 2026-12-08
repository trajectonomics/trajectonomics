import type { Identity, LogEntry } from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { type AccountKeys, createAccountKeys } from "../keys/account-keys"
import { newPersonalSpace } from "../keys/space"
import { cryptoRandom } from "../random"
import type { RelayClient } from "../relay/client"
import { stubRelay } from "./relay-stubs-testing"
import { GENERATION } from "./session-testing"

/** The account a hostile relay answers `/me` for: its keys open with `VICTIM_PASSWORD`. */
export const VICTIM: string = "victim-account"

/** The password that opens the victim's keys. */
export const VICTIM_PASSWORD: string = "Ocelot-Harbor-Quill-9162"

/** A space a relay offers the victim: the relay, the space's id, and the genesis that founded it. */
export type OfferedSpace = {
	readonly relay: RelayClient
	readonly spaceId: string
	readonly genesis: LogEntry
}

let victim: Promise<AccountKeys> | undefined

/** The victim's keys. An Argon2 wrap takes seconds, so every test that unlocks them shares the one made here. */
export function victimKeys(): Promise<AccountKeys> {
	victim ??= createAccountKeys({
		password: VICTIM_PASSWORD,
		accountId: VICTIM,
		random: cryptoRandom,
	}).then((keys) => {
		if (isAppError(keys)) throw new Error("the victim's keys did not make")
		return keys
	})
	return victim
}

/**
 * A relay that answers `/me` for the victim with a space `founder` founded, and serves that space's log: the one
 * genesis `founder` signed, under `founder`'s account id and identity keys.
 */
export async function offeredSpace(founder: {
	readonly accountId: string
	readonly identity: Identity
}): Promise<OfferedSpace> {
	const keys = await victimKeys()
	const space = await newPersonalSpace({
		accountId: founder.accountId,
		identity: founder.identity,
		random: cryptoRandom,
	})
	const relay = stubRelay({
		me: async () => ({
			ok: true,
			status: 200,
			body: {
				account_id: VICTIM,
				generation: GENERATION,
				keys: keys.bundle,
				keys_held: false,
				spaces: [{ space_id: space.spaceId, role: "owner" }],
			},
			generation: GENERATION,
		}),
		readLog: async () => ({
			ok: true,
			status: 200,
			body: { entries: [space.genesis], envelopes: [], more: false },
			generation: GENERATION,
		}),
	})
	return { relay, spaceId: space.spaceId, genesis: space.genesis }
}
