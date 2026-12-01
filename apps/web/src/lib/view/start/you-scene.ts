/**
 * The picture step You draws (design B): the people in picture order, each person's age as the echo while they type
 * or as the plan's own projection after Next, and the summary a screen reader reads. Pure.
 */
import type { Snapshot } from "../../contract"
import { type AvatarLook, type AvatarSize, avatarLook, avatarSize, fallbackName } from "./avatar"
import { asOfYear, birthYearOf } from "./defaults"
import { SETUP_PLAN_NAME } from "./setup"
import { ageThisYear } from "./words"
import { dependentsOf, type SetupPerson } from "./you"

/** One person as the picture draws them. */
export interface ScenePerson {
	readonly id: string
	readonly role: SetupPerson["role"]
	readonly name: string
	readonly age: string
	readonly look: AvatarLook
	readonly size: AvatarSize
}

/** Each person's age on the plan's first projection row, when the Snapshot read one. */
export function projectedAges(snapshot: Snapshot): ReadonlyMap<string, number> {
	const read = snapshot.reads.projections[SETUP_PLAN_NAME]
	if (read?.ok !== true) return new Map()
	const annual = read.data.tables.find((table) => table.name === "annual")
	if (annual?.name !== "annual") return new Map()
	const row = annual.rows[0]
	return new Map((row?.ages ?? []).map((age) => [age.person, age.age]))
}

/** The people in picture order: the holder, the partner beside them, then the dependents. */
export function scenePeople(
	people: readonly SetupPerson[],
	stored: readonly SetupPerson[],
	asOf: string,
	ages: ReadonlyMap<string, number> = new Map(),
): readonly ScenePerson[] {
	const storedBorn = new Map(stored.map((person) => [person.id, person.born]))
	const ordered = [
		...people.filter((person) => person.role === "holder"),
		...people.filter((person) => person.role === "partner"),
		...dependentsOf(people),
	]
	return ordered.map((person) => {
		// The plan's age is only its own while the birth year is the one it was projected from.
		const projected = storedBorn.get(person.id) === person.born ? ages.get(person.id) : undefined
		const echo = ageThisYear(asOfYear(asOf) - birthYearOf(person.born))
		return {
			id: person.id,
			role: person.role,
			name: person.name.trim() === "" ? fallbackName(person) : person.name.trim(),
			age: projected === undefined ? echo : String(projected),
			look: avatarLook(person),
			size: avatarSize(person),
		}
	})
}

/** The picture's line for a screen reader: every name and its age. */
export function sceneSummary(scene: readonly ScenePerson[]): readonly string[] {
	return scene.map((person) => `${person.name}, ${person.age}`)
}
