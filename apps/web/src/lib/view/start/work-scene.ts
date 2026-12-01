/**
 * The picture step Work draws (design): each adult in their job's outfit with a jar of the incomes they own, the
 * shared incomes and the pot between the two, and the plan's own first-year income after a save. Pure: no total is
 * ever added up here; every figure is the CLI's or the string the person typed.
 */
import type { Snapshot } from "../../contract"
import { yearSpans } from "../cashflow/span"
import { SETUP_PLAN_NAME } from "./setup"
import { incomeEcho, incomeIn, potEcho } from "./words"
import type { IncomeDraft, PotDraft } from "./work"
import type { ScenePerson } from "./you-scene"

/** One line on the picture, keyed by the income or the pot entry it echoes, so a repeated line never collides. */
export interface SceneLine {
	readonly key: string
	readonly text: string
}

/** One jar on the picture, keyed by the person whose incomes it holds, plus the shared and pot jars. */
export interface WorkScene {
	readonly people: readonly ScenePerson[]
	readonly jars: ReadonlyMap<string, readonly SceneLine[]>
	readonly shared: readonly SceneLine[]
	readonly pot: readonly SceneLine[]
	readonly income: string | null
	readonly summary: readonly string[]
}

/** One income's echo, or null while its amount is still empty. */
function echoOf(income: IncomeDraft): string | null {
	return income.amount.trim() === ""
		? null
		: incomeEcho(income.label, income.amount, income.frequency)
}

/** The lines in a person's jar: each income they own, in the row order. */
function jarLines(incomes: readonly IncomeDraft[], owner: string): readonly SceneLine[] {
	return incomes
		.filter((income) => income.owner === owner)
		.flatMap((income) => {
			const text = echoOf(income)
			return text === null ? [] : [{ key: income.id, text }]
		})
}

/** The pot's lines: one per adult who puts an amount in, with an empty amount left off the picture. */
function potLines(people: readonly ScenePerson[], pot: readonly PotDraft[]): readonly SceneLine[] {
	return pot.flatMap((entry) => {
		const person = people.find((one) => one.id === entry.person)
		return person === undefined || entry.amount.trim() === ""
			? []
			: [{ key: `pot-${entry.person}`, text: potEcho(person.name, entry.amount) }]
	})
}

/**
 * The plan's first full Reporting year and its money in, from the Cash flow page's own read: a year the As-of cuts
 * short would show a few months as a year. Null without one, or when the plan has no money in yet.
 */
export function planIncome(
	snapshot: Snapshot,
): { readonly year: number; readonly amount: string } | null {
	const read = snapshot.reads.projections[SETUP_PLAN_NAME]
	if (read?.ok !== true) return null
	const first = yearSpans(read.data).find((span) => !span.partial)
	const total = first?.totals.find((one) => one.total === "money in")
	return first === undefined || total === undefined || Number(total.amount) === 0
		? null
		: { year: first.year, amount: total.amount }
}

/** The picture's lines and its screen-reader summary. */
export function workScene(
	people: readonly ScenePerson[],
	incomes: readonly IncomeDraft[],
	pot: readonly PotDraft[],
	income: { readonly year: number; readonly amount: string } | null = null,
): WorkScene {
	const jars = new Map(people.map((person) => [person.id, jarLines(incomes, person.id)]))
	const shared = jarLines(incomes, "shared")
	const potEchoes = potLines(people, pot)
	const incomeLine = income === null ? null : incomeIn(income.year, income.amount)
	const summary = [
		...people.flatMap((person) => [
			person.name,
			...(jars.get(person.id) ?? []).map((line) => line.text),
		]),
		...shared.map((line) => line.text),
		...potEchoes.map((line) => line.text),
		...(incomeLine === null ? [] : [incomeLine]),
	]
	return { people, jars, shared, pot: potEchoes, income: incomeLine, summary }
}
