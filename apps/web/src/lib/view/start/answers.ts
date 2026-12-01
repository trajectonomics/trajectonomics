/**
 * The whole `save-setup` read-back (design E): every answer a stored plan holds, so step You's save restates the
 * rest unchanged. From the setup plan's `scenario show` it builds the body; an empty ledger answers with the
 * defaults, and a half-made plan answers with its hashes so the save takes the update path. Pure.
 */
import type { ScenarioShow, Snapshot } from "../../contract"
import { STOP_WORK_PATH } from "../../edit/guided-edit"
import type { SetupBody } from "../../edit/setup-edit"
import { taxAnswersOf } from "../../edit/setup-tax-answers"
import { costsOf, incomesOf } from "./answers-flows"
import { defaultHolder } from "./defaults"
import { halfMadeSetup, SETUP_PLAN_NAME, setupPlan } from "./setup"

type Shown = ScenarioShow["scenario"]
type Owner = SetupBody["incomes"][number]["owner"]
type HouseholdPerson = NonNullable<Shown["household"]>["people"][number]

/** One person as the answers hold them: the holder and partner under their fixed ids, a dependent as it was stored. */
function personOf(person: HouseholdPerson): SetupBody["people"][number] {
	const base = {
		name: person.displayLabel ?? "",
		born: person.born,
		lifeExpectancy: person.lifeExpectancy,
	}
	if (person.role === "dependent") {
		return {
			...base,
			id: person.id as `dep-${number}`,
			role: "dependent",
			relation: person.relation,
		}
	}
	const adult = {
		...base,
		...(person.gender === undefined ? {} : { gender: person.gender }),
		...(person.work === undefined ? {} : { work: person.work }),
	}
	return person.role === "holder"
		? { ...adult, id: "me", role: "holder" }
		: { ...adult, id: "partner", role: "partner" }
}

/** The owners an Account states, from the household's `accounts.<id>` entries. */
function accountOwnersOf(show: Shown): SetupBody["accountOwners"] {
	const owners = show.household?.owners ?? []
	return owners.flatMap((entry) => {
		if (!entry.path.startsWith("accounts.")) return []
		const owner: Owner =
			entry.person === "partner" || entry.person === "shared" ? entry.person : "me"
		return [{ account: entry.path.slice("accounts.".length), person: owner }]
	})
}

/** The stop age the household's anchor names, or null. */
function stopAgeOf(show: Shown): number | null {
	const anchor = show.household?.anchors.find((entry) => entry.path === STOP_WORK_PATH)
	return anchor !== undefined && "age" in anchor ? anchor.age : null
}

/** The body a stored setup plan states. */
function answersFrom(show: Shown, asOf: string): SetupBody {
	const household = show.household
	const people = household === null ? [defaultHolder(asOf)] : household.people.map(personOf)
	return {
		kind: "save-setup",
		plan: SETUP_PLAN_NAME,
		asOf,
		expect: { contentHash: show.contentHash, householdHash: show.householdHash },
		...(household?.married === true ? { married: true as const } : {}),
		tax: taxAnswersOf(show),
		people,
		pot: (household?.pot ?? []).map((entry) => ({ person: entry.person, amount: entry.amount })),
		incomes: incomesOf(show),
		costs: costsOf(show),
		accountOwners: accountOwnersOf(show),
		stopAge: stopAgeOf(show),
	}
}

/** The answers an empty ledger starts from: one holder, and no income, cost, Account or tax. */
function defaults(asOf: string): SetupBody {
	return {
		kind: "save-setup",
		plan: SETUP_PLAN_NAME,
		asOf,
		expect: { contentHash: null, householdHash: null },
		tax: null,
		people: [defaultHolder(asOf)],
		pot: [],
		incomes: [],
		costs: [],
		accountOwners: [],
		stopAge: null,
	}
}

/** Every answer a `save-setup` restates: the setup plan's own, or the defaults when the ledger has none. */
export function setupAnswersOf(snapshot: Snapshot): SetupBody {
	const read = snapshot.reads.documents[SETUP_PLAN_NAME]
	const show = read?.ok === true ? read.data.scenario : null
	const known = setupPlan(snapshot) !== null || halfMadeSetup(snapshot)
	return show !== null && known
		? answersFrom(show, snapshot.params.asOf)
		: defaults(snapshot.params.asOf)
}
