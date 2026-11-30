import { z } from "zod"
import { integer } from "./integer"

/** A birth month, as `traj` takes it: `YYYY-MM`. */
const monthText = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)

/** The gender a version 3 household may state for an adult (cli ADR-0089); absent means not said. */
const genderText = z.enum(["woman", "man"])

/** The closed list of work a version 3 household may state for an adult (cli ADR-0089). */
const workText = z.enum([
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
])

/** The fields every person has. `lifeExpectancy` is always stated: `traj` has no default for it (cli ADR-0048). */
const personBase = {
	id: z.string().min(1),
	// What a page reads in place of the id, such as a name in Thai (sim ADR 0032, cli ADR 0080); no key.
	displayLabel: z.string().optional(),
	born: monthText,
	lifeExpectancy: integer,
	gender: genderText.optional(),
	work: workText.optional(),
}

/** One person of a household, by role: the account holder, a partner, or a dependent. */
export const householdPerson = z.union([
	z.strictObject({ ...personBase, role: z.literal("holder") }),
	z.strictObject({ ...personBase, role: z.literal("partner"), joins: monthText.optional() }),
	z.strictObject({
		...personBase,
		role: z.literal("dependent"),
		relation: z.enum(["child", "parent", "other"]),
	}),
])
export type HouseholdPerson = z.infer<typeof householdPerson>

/** A date of a Scenario item pinned to a person's age, or to a person's life end or joining. */
export const householdAnchor = z.union([
	z.strictObject({ path: z.string().min(1), person: z.string().min(1), age: integer }),
	z.strictObject({
		path: z.string().min(1),
		person: z.string().min(1),
		at: z.enum(["lifeEnd", "joins"]),
	}),
])
export type HouseholdAnchor = z.infer<typeof householdAnchor>

/** Who owns a Flow or an Account: a person id, or `shared` for both partners (cli ADR-0076). */
export const householdOwner = z.strictObject({
	path: z.string().min(1),
	person: z.string().min(1),
})
export type HouseholdOwner = z.infer<typeof householdOwner>

/** One adult's monthly amount toward the household's one pot (cli ADR-0089). */
const householdPot = z.strictObject({
	person: z.string().min(1),
	amount: z.string(),
	frequency: z.literal("monthly"),
})

/**
 * The household document of a Scenario (`traj scenario household --json`'s input; cli ADR-0048).
 * Version 2 adds `owners`, which a version 1 household does not carry (cli ADR-0076). Version 3 may
 * also state each adult's `gender` and `work`, `married`, and the shared `pot` (cli ADR-0089).
 */
export const householdDocument = z.strictObject({
	schemaVersion: z.union([z.literal(1), z.literal(2), z.literal(3)]),
	people: z.array(householdPerson),
	anchors: z.array(householdAnchor),
	owners: z.array(householdOwner).optional(),
	married: z.literal(true).optional(),
	pot: z.array(householdPot).optional(),
})
export type HouseholdDocument = z.infer<typeof householdDocument>

/** One person's life's end, as `scenario show` states it (cli ADR-0048 amendment, #1092). */
export const lifeEnd = z.strictObject({
	person: z.string().min(1),
	// Null when the date falls outside 0001-9998, as an anchor states the same case.
	on: z.string().nullable(),
})
export type LifeEnd = z.infer<typeof lifeEnd>

/**
 * The household as `scenario show` states it: the document, then each person's life end in household
 * order. A `scenario household` write accepts `lifeEnds` and drops it, so the shown household saves
 * back. Optional so a Snapshot made before the field states no life end rather than failing to decode.
 */
export const householdShown = householdDocument.extend({
	lifeEnds: z.array(lifeEnd).optional(),
})
export type HouseholdShown = z.infer<typeof householdShown>
