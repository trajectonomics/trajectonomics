/**
 * Step Spending's rows (design): the closed categories, one free row per added cost, and one row per dependent the
 * household holds. Pure: the answers in, the rows out; money stays the decimal string the person typed.
 */
import { fallbackName } from "./avatar"
import { costsFor } from "./spend-words"
import { START_WORDS as W } from "./words"
import type { SetupOwner, SetupPerson } from "./you"

/** The seven categories, in the order the step asks them. */
export const SPEND_CATEGORIES: readonly string[] = [
	W.homeRent,
	W.food,
	W.gettingAround,
	W.billsPhone,
	W.familySupport,
	W.healthInsurance,
	W.funShopping,
]

/** The ages a child's cost may stop at. */
export const CHILD_UNTIL_AGES = [18, 22, 25] as const

/** A cost's end: the dependent's age, or the end of their life. */
export type SpendUntil =
	| { readonly person: string; readonly age: number }
	| { readonly person: string; readonly at: "lifeEnd" }

/** One category row: a stored cost keeps its id, and an empty one sends nothing. */
export interface SpendCategoryRow {
	readonly name: string
	readonly id: `out-${number}` | null
	readonly amount: string
	readonly frequency: "monthly" | "annual"
	readonly owner: SetupOwner
	/** The stored cost's place, so an unchanged save keeps the document's order; -1 for a new row. */
	readonly order: number
}

/** One free row a person adds: "Insurance", a monthly or yearly amount, whose it is, and any end it was stored with. */
export interface SpendFreeRow {
	readonly id: `out-${number}`
	readonly label: string
	readonly amount: string
	readonly frequency: "monthly" | "annual"
	readonly owner: SetupOwner
	/** A stored end an untouched row sends back, or null for a row a person adds. */
	readonly until: SpendUntil | null
	readonly order: number
}

/** One dependent's cost row: what the household pays for them, and when it stops. */
export interface SpendDependentRow {
	readonly person: string
	readonly id: `out-${number}` | null
	readonly label: string
	readonly amount: string
	readonly frequency: "monthly" | "annual"
	readonly owner: SetupOwner
	readonly until: SpendUntil
	readonly order: number
}

/** Every row the Spending step holds. */
export interface SpendAnswers {
	readonly categories: readonly SpendCategoryRow[]
	readonly free: readonly SpendFreeRow[]
	readonly dependents: readonly SpendDependentRow[]
}

/** Whether the household has a partner, which every Whose, Paid by and Shared needs. */
export function hasPartnerOf(people: readonly SetupPerson[]): boolean {
	return people.some((person) => person.role === "partner")
}

/** The owner a new category or free row starts on: Shared with a partner, else the holder. */
export function defaultOwner(hasPartner: boolean): SetupOwner {
	return hasPartner ? "shared" : "me"
}

/** The payer a dependent's cost starts on: Shared for a child, the holder for a parent or someone else. */
export function defaultDependentOwner(person: SetupPerson, hasPartner: boolean): SetupOwner {
	if (!hasPartner) return "me"
	return person.role === "dependent" && person.relation === "child" ? "shared" : "me"
}

/** The end a dependent's cost starts on: age 22 for a child, life's end for anyone else. */
export function defaultUntil(person: SetupPerson): SpendUntil {
	return person.role === "dependent" && person.relation === "child"
		? { person: person.id, age: 22 }
		: { person: person.id, at: "lifeEnd" }
}

/** The name a dependent's cost label uses, or the fallback their relation gives. */
export function dependentName(person: SetupPerson): string {
	return person.name.trim() === "" ? fallbackName(person) : person.name.trim()
}

/** A dependent's stored end, or the end their life gives when the cost states none. */
export function spendUntilOf(person: string, until: SpendUntil | undefined): SpendUntil {
	return until ?? { person, at: "lifeEnd" }
}

/** The label a dependent's row takes: "Costs for Mai", cut to the schema's 80 characters. */
export function dependentLabelOf(person: SetupPerson): string {
	return costsFor(dependentName(person)).slice(0, 80)
}

export { spendAnswersOf } from "./spend-read"
