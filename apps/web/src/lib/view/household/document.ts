/**
 * The household document with one person or one anchor put in or taken out. Each returns the whole
 * household, which the Edit saves as one `traj scenario household` write. A new household starts with
 * its first person and no anchors. A removed adult takes their pot entry with them, and a household
 * with no partner left states no `married`, because `traj` refuses either (cli ADR-0089).
 */
import type { HouseholdAnchor, HouseholdDocument, HouseholdPerson } from "../../contract"

/** The household without one person's pot entry, and without the list when it was the last one. */
function withoutPot(household: HouseholdDocument, id: string): HouseholdDocument {
	if (household.pot === undefined) return household
	const pot = household.pot.filter((entry) => entry.person !== id)
	if (pot.length > 0) return { ...household, pot }
	const { pot: _empty, ...rest } = household
	return rest
}

/** The household without `married` when no partner is left to be married to. */
function withoutStaleMarriage(household: HouseholdDocument): HouseholdDocument {
	if (household.married === undefined) return household
	if (household.people.some((person) => person.role === "partner")) return household
	const { married: _unpartnered, ...rest } = household
	return rest
}

/** The household with one person put in, replaced where its id is held, or appended. */
export function householdWithPerson(
	household: HouseholdDocument | null,
	person: HouseholdPerson,
): HouseholdDocument {
	const current = household ?? { schemaVersion: 1 as const, people: [], anchors: [] }
	const people = current.people.some((existing) => existing.id === person.id)
		? current.people.map((existing) => (existing.id === person.id ? person : existing))
		: [...current.people, person]
	const next = { ...current, people }
	return withoutStaleMarriage(person.role === "dependent" ? withoutPot(next, person.id) : next)
}

/** The household without the person of that id. Its anchors are kept, so `traj` refuses one that names a removed person. */
export function householdWithoutPerson(
	household: HouseholdDocument,
	id: string,
): HouseholdDocument {
	const people = household.people.filter((person) => person.id !== id)
	return withoutStaleMarriage(withoutPot({ ...household, people }, id))
}

/** The household with one anchor put in, replacing the one that pins the same path. */
export function householdWithAnchor(
	household: HouseholdDocument,
	anchor: HouseholdAnchor,
): HouseholdDocument {
	const anchors = household.anchors.filter((existing) => existing.path !== anchor.path)
	return { ...household, anchors: [...anchors, anchor] }
}

/** The household without the anchor of that path: the dates it pinned stay as they are. */
export function householdWithoutAnchor(
	household: HouseholdDocument,
	path: string,
): HouseholdDocument {
	return { ...household, anchors: household.anchors.filter((anchor) => anchor.path !== path) }
}
