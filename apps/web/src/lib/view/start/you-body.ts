/**
 * The answers a step You save sends (design E and I): the people the form edits replace the stored ones, and a
 * Remove forces the references it would dangle — a partner's Owners, a dependent's costs, the shared pot. Pure.
 */
import type { ScenarioDocument } from "../../contract"
import type { SetupBody } from "../../edit/setup-edit"
import { setupHousehold } from "../../edit/setup-household"
import type { SetupRefusal, SetupWritten } from "../../edit/setup-refusal"
import { START_WORDS as W } from "./words"
import type { SetupOwner, SetupPerson } from "./you"
import { taxAfterPeople } from "./you-tax"

/** One Owner after a Remove: an adult who is still there, else the holder, and `shared` only while a partner is. */
function ownerAfter(owner: string, adults: ReadonlySet<string>, hasPartner: boolean): SetupOwner {
	if (owner === "shared") return hasPartner ? "shared" : "me"
	return adults.has(owner) ? (owner as SetupOwner) : "me"
}

/** The answers with step You's people in place, and everything a Remove forces (a partner's Owners, a dependent's costs). */
export function bodyWithPeople(body: SetupBody, people: readonly SetupPerson[]): SetupBody {
	const { married, ...rest } = body
	const adults = new Set<string>(
		people.filter((person) => person.role !== "dependent").map((person) => person.id),
	)
	const hasPartner = adults.has("partner")
	const owner = (who: string) => ownerAfter(who, adults, hasPartner)
	const costs = body.costs.filter((cost) => {
		const until = cost.until
		return until === undefined || people.some((person) => person.id === until.person)
	})
	const next: SetupBody = {
		...rest,
		...(hasPartner && married === true ? { married: true as const } : {}),
		people: [...people],
		incomes: body.incomes.map((income) => ({ ...income, owner: owner(income.owner) })),
		costs: costs.map((cost) => ({ ...cost, owner: owner(cost.owner) })),
		accountOwners: body.accountOwners.map((entry) => ({
			...entry,
			person: owner(entry.person),
		})),
		pot: (body.pot ?? []).filter((entry) => adults.has(entry.person)),
	}
	return { ...next, tax: taxAfterPeople(body, next) }
}

/** The plan the refusal map reads for a save, whose flows step You does not edit. */
const NO_PLAN: ScenarioDocument = { currency: "THB", accounts: [], flows: [] }

/** What a save built, in the shape a refused `save-setup` names its paths by. */
export function setupWrittenOf(body: SetupBody): SetupWritten {
	return { plan: NO_PLAN, household: setupHousehold(body) }
}

/** The first rule the answers break, with the row a person's path names. */
export function problemOf(
	error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] },
	body: SetupBody,
): SetupRefusal {
	const issue = error.issues[0]
	const path = issue?.path.join(".")
	const person = path?.startsWith("people.") ? body.people[Number(issue?.path[1])] : undefined
	return {
		row: person?.id ?? null,
		message: issue?.message ?? W.nothingSaved,
		hint: null,
		fromCli: false,
	}
}
