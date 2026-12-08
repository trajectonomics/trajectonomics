/** The threats of ADR 0007 that no hostile-relay scenario tests, each with the reason. */
export const UNTESTED_NOTE =
	"The threat rows of ADR 0007 that have no hostile-relay scenario in this folder, each with the reason. tooling/guards/sync-scenarios.ts fails a threat that has neither a scenario here nor a line in this file."

export const UNTESTED: readonly { readonly threat: string; readonly reason: string }[] = [
	{
		threat: "T8",
		reason:
			"Nothing technical stops a relay that colludes with the trusted contact; it can release the envelopes only to the contact the person chose (ADR 0005). The waiting period is the relay's promise, not a check a device can make.",
	},
	{
		threat: "T12",
		reason:
			"The defence is the Android Keystore's non-exportable key, a property of the phone; no relay message or sync-core function is involved.",
	},
	{
		threat: "T15",
		reason:
			"The index key does not rotate by design (ADR 0003). The row states what it reveals; there is nothing a device can refuse.",
	},
	{
		threat: "T16",
		reason:
			"A kit is meant to act as the person. The defence is the email and the forced rotation that follow its use (ADR 0005), which belong to the account platform and the apps, not to a relay message.",
	},
	{
		threat: "T18",
		reason:
			"A sign-in yields a token, never keys. That a wrap opens only with its password, recovery key or kit is pinned by password.json and recovery-wrap.json, not by a relay scenario.",
	},
]
