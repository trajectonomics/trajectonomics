/**
 * The picture step Spending draws (design): the adults with the costs they own, the shared ones between them, and each
 * dependent beside their payer with their cost's tag. Pure: no total is ever added up here.
 */
import type { SpendAnswers, SpendDependentRow } from "./spend"
import type { PlanSpending } from "./spend-plan"
import {
	savedAmount,
	shortAmount,
	spendEcho,
	spendingIn,
	untilEcho,
	untilYear,
} from "./spend-words"
import type { SceneLine } from "./work-scene"
import type { ScenePerson } from "./you-scene"

export interface SceneDependent {
	readonly person: ScenePerson
	readonly payer: string
	readonly tag: string | null
}

export interface SpendScene {
	readonly adults: readonly ScenePerson[]
	readonly lines: ReadonlyMap<string, readonly SceneLine[]>
	readonly dependents: readonly SceneDependent[]
	readonly spending: string | null
	readonly balance: string | null
	readonly summary: readonly string[]
}

function untilText(row: SpendDependentRow, ends: ReadonlyMap<string, number>): string {
	const year = row.id === null ? undefined : ends.get(row.id)
	return year === undefined ? untilEcho("age" in row.until ? row.until.age : null) : untilYear(year)
}

function lineOf(
	key: string,
	label: string,
	amount: string,
	frequency: "monthly" | "annual",
): SceneLine | null {
	return amount.trim() === "" ? null : { key, text: spendEcho(label, amount, frequency) }
}

function linesFor(answers: SpendAnswers, owner: string): readonly SceneLine[] {
	const categories = answers.categories
		.filter((row) => row.owner === owner)
		.map((row) => lineOf(row.id ?? `cat-${row.name}`, row.name, row.amount, row.frequency))
	const free = answers.free
		.filter((row) => row.owner === owner)
		.map((row) => lineOf(row.id, row.label, row.amount, row.frequency))
	return [...categories, ...free].flatMap((line) => (line === null ? [] : [line]))
}

/** The dependents, each beside the adult or the shared group their cost's owner names. */
function dependentScenes(
	people: readonly ScenePerson[],
	answers: SpendAnswers,
	ends: ReadonlyMap<string, number>,
): readonly SceneDependent[] {
	return answers.dependents.flatMap((row) => {
		const person = people.find((one) => one.id === row.person)
		if (person === undefined) return []
		const line = lineOf(row.id ?? row.person, row.label, row.amount, row.frequency)
		const tag = line === null ? null : `${line.text} · ${untilText(row, ends)}`
		return [{ person, payer: row.owner, tag }]
	})
}

/** The picture's lines by owner, its dependents, and its screen-reader summary. */
export function spendScene(
	people: readonly ScenePerson[],
	answers: SpendAnswers,
	ends: ReadonlyMap<string, number>,
	plan: PlanSpending | null,
): SpendScene {
	const adults = people.filter((person) => person.role !== "dependent")
	const lines = new Map(
		[...adults.map((person) => person.id), "shared"].map((owner) => [
			owner,
			linesFor(answers, owner),
		]),
	)
	const dependents = dependentScenes(people, answers, ends)
	const spending = plan === null ? null : spendingIn(plan.year, plan.spending)
	const balance =
		plan?.saved != null
			? savedAmount(plan.saved)
			: plan?.short != null
				? shortAmount(plan.short)
				: null
	const summary = [
		...adults.flatMap((person) => [
			person.name,
			...(lines.get(person.id) ?? []).map((line) => line.text),
		]),
		...(lines.get("shared") ?? []).map((line) => line.text),
		...dependents.flatMap((one) => (one.tag === null ? [] : [one.person.name, one.tag])),
		...(spending === null ? [] : [spending]),
		...(balance === null ? [] : [balance]),
	]
	return { adults, lines, dependents, spending, balance, summary }
}
