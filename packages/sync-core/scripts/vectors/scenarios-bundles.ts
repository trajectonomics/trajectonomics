import { publicKeysOf } from "./log-builder"
import { bundleOf } from "./scenario-bundles"
import type { Definition } from "./scenario-definition"
import { baseStart } from "./scenario-helpers"

const withBundle = baseStart({
	bundle: {
		accountId: "acc-ana",
		trustedSigningKey: publicKeysOf("ana").ed25519,
		lastSeenVersion: 3,
	},
})

/** The T1 rows: a relay that serves an old bundle, or signs a newer one itself. */
export function bundleScenarios(): Definition[] {
	return [
		{
			id: "t1-older-bundle",
			threat: "T1",
			description:
				"The relay serves a bundle signed at a version older than the newest one the device has seen. The device refuses it, and accepts only a version at or above its last one.",
			start: withBundle,
			steps: [
				{ relay: "bundle", bundle: bundleOf(2, "ana") },
				{ relay: "bundle", bundle: bundleOf(4, "ana") },
			],
			verdicts: [[{ verdict: "refused", problem: "bad-bundle" }], [{ verdict: "applied" }]],
		},
		{
			id: "t1-relay-signed-bundle",
			threat: "T1",
			description:
				"The relay signs a newer bundle with its own key, once with the account's public keys and once with its own. The device checks the signature against the key it trusts from its own sign-in, so both are refused.",
			start: withBundle,
			steps: [
				{ relay: "bundle", bundle: bundleOf(5, "relay", "ana") },
				{ relay: "bundle", bundle: bundleOf(5, "relay") },
				{ relay: "bundle", bundle: bundleOf(4, "ana") },
			],
			verdicts: [
				[{ verdict: "refused", problem: "bad-bundle" }],
				[{ verdict: "refused", problem: "bad-bundle" }],
				[{ verdict: "applied" }],
			],
		},
	]
}
