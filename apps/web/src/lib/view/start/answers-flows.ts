/**
 * The income and cost answers a stored setup plan states (design E): its document's Flows, with the Owner the
 * household gives, the end each Anchor pins and `earned`. Pure: the show in, the rows out.
 */
import type { ScenarioShow } from "../../contract"
import type { SetupBody } from "../../edit/setup-edit"

type Shown = ScenarioShow["scenario"]
type Flow = Shown["document"]["flows"][number]
type Owner = SetupBody["incomes"][number]["owner"]
type Frequency = "monthly" | "annual"

/** An owner as the answers state it: a person who is still an adult, or the holder. */
function ownerOf(show: Shown, flowId: string): Owner {
	const owner = show.household?.owners?.find((entry) => entry.path === `flows.${flowId}`)?.person
	return owner === "partner" || owner === "shared" ? owner : "me"
}

/** A cost's end as the Anchors state it, or nothing when it has no anchor. */
function untilOf(show: Shown, flowId: string): Pick<SetupBody["costs"][number], "until"> {
	const anchor = show.household?.anchors.find((entry) => entry.path === `flows.${flowId}.end`)
	if (anchor === undefined) return {}
	if ("age" in anchor) return { until: { person: anchor.person, age: anchor.age } }
	if (anchor.at !== "lifeEnd") return {}
	return { until: { person: anchor.person, at: "lifeEnd" } }
}

/** A Flow's frequency when the answers can state it, or null for one the setup never writes. */
function frequencyOf(flow: Flow): Frequency | null {
	return flow.frequency === "monthly" || flow.frequency === "annual" ? flow.frequency : null
}

/** One income Flow as an answer, or null for a Flow the setup never writes. */
function incomeOf(show: Shown, flow: Flow): SetupBody["incomes"][number] | null {
	const frequency = frequencyOf(flow)
	if (flow.kind !== "income" || frequency === null || flow.amount === undefined) return null
	if (!/^in-\d+$/.test(flow.id)) return null
	return {
		id: flow.id as `in-${number}`,
		label: flow.displayLabel ?? flow.id,
		amount: flow.amount,
		frequency,
		earned: flow.earned ?? false,
		owner: ownerOf(show, flow.id),
	}
}

/** One cost Flow as an answer, or null for a Flow the setup never writes. */
function costOf(show: Shown, flow: Flow): SetupBody["costs"][number] | null {
	const frequency = frequencyOf(flow)
	if (flow.kind !== "expense" || frequency === null || flow.amount === undefined) return null
	if (!/^out-\d+$/.test(flow.id)) return null
	return {
		id: flow.id as `out-${number}`,
		label: flow.displayLabel ?? flow.id,
		amount: flow.amount,
		frequency,
		owner: ownerOf(show, flow.id),
		...untilOf(show, flow.id),
	}
}

/** The plan's income Flows as answers, in the document's order. */
export function incomesOf(show: Shown): SetupBody["incomes"] {
	const { flows } = show.document
	return flows.flatMap((flow) => incomeOf(show, flow) ?? [])
}

/** The plan's cost Flows as answers, in the document's order. */
export function costsOf(show: Shown): SetupBody["costs"] {
	const { flows } = show.document
	return flows.flatMap((flow) => costOf(show, flow) ?? [])
}
