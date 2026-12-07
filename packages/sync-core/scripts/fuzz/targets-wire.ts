import { logAppendInvariant } from "./log-append-invariant"
import { refusedWhen, type Target } from "./target"
import { CHANGE_LEAVES, entryLeaves, entryOptional } from "./targets-shared"

const wireRoot = { json: [""], retype: [""] }

const wire = (
	name: string,
	leaves: Record<string, string>,
	extra: Partial<Target["spec"]> = {},
) => ({
	name,
	op: name,
	spec: { ...wireRoot, leaves, ...extra },
	candidates: (v: Parameters<Target["candidates"]>[0]) =>
		v.cases("wire.json", name).map((c) => ({ name: c.name, input: c.inputs })),
	refused: refusedWhen("valid", false),
	neverThrows: true,
})

export const WIRE_TARGETS: Target[] = [
	wire("wire-pull", { cursor: "int", limit: "int" }, { free: [""] }),
	wire("wire-push", CHANGE_LEAVES, { free: [] }),
	wire(
		"wire-pull-response",
		{
			...CHANGE_LEAVES,
			"changes[*].seq": "int",
			"changes[*].author": "text",
			cursor: "int",
			more: "bool",
		},
		{ free: [] },
	),
	{
		...wire(
			"wire-log-append",
			{
				...entryLeaves("entry"),
				"envelopes[*].sealed": "b64u113 sealed",
				"envelopes[*].recipient": "text",
				"envelopes[*].epoch": "int",
			},
			{
				unordered: ["envelopes"],
				optional: entryOptional("entry"),
				free: [""],
			},
		),
		// The hash and the envelopes are bound to each other, not each on its own: an invariant.
		invariant: logAppendInvariant,
	},
]
