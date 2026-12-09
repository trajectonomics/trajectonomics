import { fromHex, type JsonObject, makeJoinRequest } from "../../src/index"
import { FIX } from "./fixtures"
import { fixed, fixedHex } from "./helpers"
import { accountOf, publicKeysOf } from "./log-people"
import type { Definition } from "./scenario-definition"
import { baseStart } from "./scenario-helpers"

/**
 * The T4 row of step 4 (ADR 0010, decision 3). A relay or a writer offers a join request whose invitee keys
 * the invite secret does not bind: the MAC was computed over other keys, or under another secret. The device
 * refuses each one with `bad-mac`, and an honest request bound by the secret applies on the next step.
 */
export function inviteScenarios(): Definition[] {
	const secret = fixedHex("t4-invite-bad-hmac secret", 32)
	const wrongSecret = fixedHex("t4-invite-bad-hmac wrong secret", 32)
	const honest = makeJoinRequest({
		secret: fromHex(secret),
		spaceId: FIX.spaceId,
		accountId: accountOf("cam"),
		publicKeys: publicKeysOf("cam"),
		name: "Cam",
		random: () => fixed("t4-invite-bad-hmac nonce", 24),
	}) as unknown as JsonObject
	const forged = makeJoinRequest({
		secret: fromHex(wrongSecret),
		spaceId: FIX.spaceId,
		accountId: accountOf("cam-evil"),
		publicKeys: publicKeysOf("cam-evil"),
		name: "Cam",
		random: () => fixed("t4-invite-bad-hmac wrong nonce", 24),
	}) as unknown as JsonObject
	return [
		{
			id: "t4-invite-bad-hmac",
			threat: "T4",
			description:
				"A relay or a writer offers join requests for an open invite whose secret this device holds. Step 0 swaps the invitee's public keys in cam's honest request, so its MAC binds other keys and the device refuses it as bad-mac. Step 1 is a request built under a wrong secret for cam-evil's keys: its MAC does not verify under the invite secret, so it is refused as bad-mac too. Step 2 is the honest request for cam, bound by the invite secret, and it applies. The invite's MAC is what binds the invitee's keys to the secret, so swapping a key breaks it.",
			start: baseStart(),
			steps: [
				{
					relay: "join-request",
					secret,
					request: { ...honest, public_keys: publicKeysOf("cam-evil") },
				},
				{ relay: "join-request", secret, request: forged },
				{ relay: "join-request", secret, request: honest },
			],
			verdicts: [
				[{ verdict: "refused", problem: "bad-mac" }],
				[{ verdict: "refused", problem: "bad-mac" }],
				[{ verdict: "applied" }],
			],
		},
	]
}
