import type { Snapshot } from "../../contract"
import type { SetupBody } from "../../edit/setup-edit"
import { setupAnswersOf } from "./answers"
import {
	defaultDependentOwner,
	defaultOwner,
	defaultUntil,
	dependentLabelOf,
	SPEND_CATEGORIES,
	type SpendAnswers,
	type SpendCategoryRow,
	type SpendDependentRow,
	type SpendFreeRow,
	spendUntilOf,
} from "./spend"
import { dependentsOf, type SetupPerson } from "./you"

type Cost = SetupBody["costs"][number]
type Take = (
	predicate: (cost: Cost) => boolean,
) => { readonly cost: Cost; readonly index: number } | null

function taker(costs: readonly Cost[], used: Set<number>): Take {
	return (predicate) => {
		const index = costs.findIndex((cost, at) => !used.has(at) && predicate(cost))
		if (index < 0) return null
		used.add(index)
		const cost = costs[index]
		return cost === undefined ? null : { cost, index }
	}
}

function categoryRows(body: SetupBody, used: Set<number>): readonly SpendCategoryRow[] {
	const take = taker(body.costs, used)
	const owner = defaultOwner(body.people.some((person) => person.role === "partner"))
	return SPEND_CATEGORIES.map((name) => {
		const found = take(
			(cost) => cost.label === name && cost.frequency === "monthly" && cost.until === undefined,
		)
		if (found === null)
			return { name, id: null, amount: "", frequency: "monthly" as const, owner, order: -1 }
		return {
			name,
			id: found.cost.id as `out-${number}`,
			amount: found.cost.amount,
			frequency: found.cost.frequency,
			owner: found.cost.owner,
			order: found.index,
		}
	})
}

/** One dependent's row: the cost whose `until` names them, or the row a fresh answer starts from. */
function dependentRow(body: SetupBody, person: SetupPerson, take: Take): SpendDependentRow {
	const hasPartner = body.people.some((one) => one.role === "partner")
	const found = take((cost) => cost.until?.person === person.id)
	if (found === null)
		return {
			person: person.id,
			id: null,
			label: dependentLabelOf(person),
			amount: "",
			frequency: "monthly" as const,
			owner: defaultDependentOwner(person, hasPartner),
			until: defaultUntil(person),
			order: -1,
		}
	const { until } = found.cost
	return {
		person: person.id,
		id: found.cost.id as `out-${number}`,
		label: found.cost.label,
		amount: found.cost.amount,
		frequency: found.cost.frequency,
		owner: found.cost.owner,
		until: spendUntilOf(person.id, until),
		order: found.index,
	}
}

function freeRows(body: SetupBody, used: Set<number>): readonly SpendFreeRow[] {
	return body.costs.flatMap((cost, index) =>
		used.has(index)
			? []
			: [
					{
						id: cost.id as `out-${number}`,
						label: cost.label,
						amount: cost.amount,
						frequency: cost.frequency,
						owner: cost.owner,
						until: cost.until ?? null,
						order: index,
					},
				],
	)
}

/** The rows a stored setup plan reads back, or the empty rows a fresh one starts from. */
export function spendAnswersOf(snapshot: Snapshot): SpendAnswers {
	const body = setupAnswersOf(snapshot)
	const used = new Set<number>()
	const take = taker(body.costs, used)
	const categories = categoryRows(body, used)
	const dependents = dependentsOf(body.people).map((person) => dependentRow(body, person, take))
	return { categories, free: freeRows(body, used), dependents }
}
