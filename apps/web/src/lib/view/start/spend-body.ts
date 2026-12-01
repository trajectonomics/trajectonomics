import { setupFlowIds } from "../../edit/setup-document"
import type { SetupBody, SetupEdit } from "../../edit/setup-edit"
import { setupHousehold } from "../../edit/setup-household"
import type { SetupWritten } from "../../edit/setup-refusal"
import { hasPartnerOf, type SpendAnswers } from "./spend"
import { plainAmount } from "./work"
import { nextCostId } from "./work-ids"

interface Entry {
	readonly order: number
	readonly id: `out-${number}` | null
	readonly build: (id: `out-${number}`) => SetupEdit["costs"][number]
}

function categoryEntry(row: SpendAnswers["categories"][number]): Entry {
	return {
		order: row.order,
		id: row.id,
		build: (id) => ({
			id,
			label: row.name,
			amount: plainAmount(row.amount),
			frequency: row.frequency,
			owner: row.owner,
		}),
	}
}

function freeEntry(row: SpendAnswers["free"][number]): Entry {
	return {
		order: row.order,
		id: row.id,
		build: (id) => ({
			id,
			label: row.label,
			amount: plainAmount(row.amount),
			frequency: row.frequency,
			owner: row.owner,
			...(row.until === null ? {} : { until: row.until }),
		}),
	}
}

function dependentEntry(row: SpendAnswers["dependents"][number]): Entry {
	return {
		order: row.order,
		id: row.id,
		build: (id) => ({
			id,
			label: row.label,
			amount: plainAmount(row.amount),
			frequency: row.frequency,
			owner: row.owner,
			until: row.until,
		}),
	}
}

function entriesOf(answers: SpendAnswers): readonly Entry[] {
	return [
		...answers.categories.filter((row) => row.amount.trim() !== "").map(categoryEntry),
		...answers.free.map(freeEntry),
		...answers.dependents.filter((row) => row.amount.trim() !== "").map(dependentEntry),
	]
}

function poolOf(stored: SetupBody, answers: SpendAnswers): string[] {
	return [
		...stored.incomes.map((income) => income.id),
		...stored.costs.map((cost) => cost.id),
		...answers.categories.flatMap((row) => (row.id === null ? [] : [row.id])),
		...answers.free.map((row) => row.id),
		...answers.dependents.flatMap((row) => (row.id === null ? [] : [row.id])),
	]
}

export function bodyWithCosts(stored: SetupBody, answers: SpendAnswers): SetupBody {
	const hasPartner = hasPartnerOf(stored.people)
	const pool = poolOf(stored, answers)
	const idOf = (row: Entry): `out-${number}` => {
		if (row.id !== null) return row.id
		const id = nextCostId(pool)
		pool.push(id)
		return id
	}
	const entries = entriesOf(answers)
	const kept = entries.filter((entry) => entry.order >= 0).sort((a, b) => a.order - b.order)
	const fresh = entries
		.filter((entry) => entry.order < 0)
		.map((entry) => entry.build(idOf(entry)))
		.sort((a, b) => Number(a.id.slice(4)) - Number(b.id.slice(4)))
	const costs = [...kept.map((entry) => entry.build(idOf(entry))), ...fresh].map((cost) =>
		hasPartner ? cost : { ...cost, owner: "me" as const },
	)
	return { ...stored, costs }
}

export function spendWrittenOf(body: SetupBody): SetupWritten {
	return {
		plan: { flows: setupFlowIds(body).map((id) => ({ id })) },
		household: setupHousehold(body),
	}
}
