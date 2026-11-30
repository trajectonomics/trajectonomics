import { canonicalJson } from "../../store/canonical"
import { ageDate, joinsDate } from "./dates"

/**
 * The household's model (cli ADR-0048): people, anchors and Owners, as the rules and both resolvers read
 * them. Declared by hand so the exported types never depend on unexported schema constants.
 */

/** The gender a version 3 household may state for an adult (cli ADR-0089); absent means not said. */
export type Gender = "woman" | "man"

/** The closed list of work a version 3 household may state for an adult (cli ADR-0089). */
export const WORK = [
	"office",
	"government",
	"teacher",
	"health",
	"tech",
	"business",
	"freelance",
	"student",
	"homemaker",
	"retired",
	"other",
] as const

export type Work = (typeof WORK)[number]

type PersonBase = {
	id: string
	born: string
	lifeExpectancy: number
	displayLabel?: string | undefined
	gender?: Gender | undefined
	work?: Work | undefined
}

export type Person =
	| (PersonBase & { role: "holder" })
	| (PersonBase & { role: "partner"; joins?: string | undefined })
	| (PersonBase & { role: "dependent"; relation: "child" | "parent" | "other" })

/** An anchor pins one dotted path to an age of its person, or to life's end or a partner's join. */
export type Anchor = { path: string; person: string } & (
	| { age: number }
	| { at: "lifeEnd" | "joins" }
)

/** The value of an Owner that belongs to both partners (cli ADR-0076). Reserved from schema version 2. */
export const SHARED = "shared"

/** An Owner: the person, or `shared`, whose Flow or Account the path names (cli ADR-0076). */
export type Owner = { path: string; person: string }

/** One adult's monthly amount toward the household's one pot, presentation only (cli ADR-0089). */
export type Pot = { person: string; amount: string; frequency: "monthly" }

/**
 * A household. Version 1 states people and anchors; version 2 adds `owners`, which version 1 does
 * not carry, so a version 1 household reads as one with no Owners and its stored bytes never change
 * (cli ADR-0076). Version 3 adds the optional `gender` and `work` of each adult, `married` and the
 * presentation-only `pot` (cli ADR-0089); no engine reads them.
 */
export type Household = {
	schemaVersion: 1 | 2 | 3
	people: Person[]
	anchors: Anchor[]
	owners?: Owner[] | undefined
	married?: true | undefined
	pot?: Pot[] | undefined
}

export function byId(people: readonly Person[]): Map<string, Person> {
	return new Map(people.map((entry) => [entry.id, entry]))
}

/** The date an anchor resolves to for its person, or null when that is outside 0001-9998. */
export function anchorDate(people: readonly Person[], entry: Anchor): string | null {
	const who = byId(people).get(entry.person)
	if (who === undefined) return null
	if ("age" in entry) return ageDate(who.born, entry.age)
	if (entry.at === "lifeEnd") return ageDate(who.born, who.lifeExpectancy)
	return who.role === "partner" && who.joins !== undefined ? joinsDate(who.joins) : null
}

/**
 * The household as a write keeps it: `scenario show` states `lifeEnds` beside the document, and a
 * write accepts it and drops it, so the shown household can be saved back unchanged (cli ADR-0048
 * amendment, #1092).
 */
export function writtenHousehold(household: Household): Household {
	const { lifeEnds: _lifeEnds, ...rest } = household as Household & { lifeEnds?: unknown }
	return rest
}

/** The stored form: RFC 8785 canonical text, as every Scenario row keeps its document. */
export function canonicalHousehold(household: Household): string {
	return canonicalJson(writtenHousehold(household), "document")
}
