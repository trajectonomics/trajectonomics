/**
 * The household a `save-setup` writes, version 3 (cli ADR 0089): the people under fixed ids, the stop age and each
 * cost's end as anchors, the Owners (only when there is a partner), `married` and the shared pot (design E). Pure: the
 * body in, the household out.
 */
import type { HouseholdAnchor, HouseholdDocument, HouseholdPerson } from "../contract"
import { STOP_WORK_PATH } from "./guided-edit"
import type { SetupEdit } from "./setup-edit"

type Person = SetupEdit["people"][number]
type Owner = NonNullable<HouseholdDocument["owners"]>[number]
type Cost = SetupEdit["costs"][number]

/** One person as the household holds them: the name a label, `relation` for a dependent, the outfit fields for adults. */
function householdPerson(person: Person): HouseholdPerson {
	const base = {
		id: person.id,
		born: person.born,
		lifeExpectancy: person.lifeExpectancy,
		...(person.name === "" ? {} : { displayLabel: person.name }),
	}
	if (person.role === "dependent") {
		return { ...base, role: "dependent", relation: person.relation }
	}
	return {
		...base,
		role: person.role,
		...(person.gender === undefined ? {} : { gender: person.gender }),
		...(person.work === undefined ? {} : { work: person.work }),
	}
}

/** A cost's end as an anchor: the dependent's age, or the end of their life; none for a cost with no `until`. */
function untilAnchor(cost: Cost): HouseholdAnchor[] {
	const { until } = cost
	if (until === undefined) return []
	const path = `flows.${cost.id}.end`
	return "age" in until
		? [{ path, person: until.person, age: until.age }]
		: [{ path, person: until.person, at: "lifeEnd" }]
}

/** The household one save-setup writes. */
export function setupHousehold(body: SetupEdit): HouseholdDocument {
	const hasPartner = body.people.some((person) => person.role === "partner")
	const anchors: HouseholdAnchor[] = [
		...(body.stopAge === null ? [] : [{ path: STOP_WORK_PATH, person: "me", age: body.stopAge }]),
		...body.costs.flatMap(untilAnchor),
	]
	const owners: Owner[] = hasPartner
		? [
				...body.incomes.map((income) => ({
					path: `flows.${income.id}`,
					person: income.owner,
				})),
				...body.costs.map((cost) => ({ path: `flows.${cost.id}`, person: cost.owner })),
				...body.accountOwners.map((entry) => ({
					path: `accounts.${entry.account}`,
					person: entry.person,
				})),
			]
		: []
	const pot = (body.pot ?? []).map((entry) => ({
		person: entry.person,
		amount: entry.amount,
		frequency: "monthly" as const,
	}))
	return {
		schemaVersion: 3,
		people: body.people.map(householdPerson),
		anchors,
		owners,
		...(body.married === true ? { married: true as const } : {}),
		...(pot.length === 0 ? {} : { pot }),
	}
}

/**
 * The same household with no Anchors and no Owners, which an update writes before its plan (design I): the stored
 * Anchors cannot resolve a stale date onto the incoming document, and the version 3 household that tells the setup
 * plan stays, so a refused step never locks the person out.
 */
export function strippedHousehold(body: SetupEdit): HouseholdDocument {
	return { ...setupHousehold(body), anchors: [], owners: [] }
}
