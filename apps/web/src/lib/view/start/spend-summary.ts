/** The screen-reader summary of the Spending picture (design): each group's line is labelled with the group it is in. */
import type { SceneDependent } from "./spend-scene"
import { START_WORDS as W } from "./words"
import type { SceneLine } from "./work-scene"
import type { ScenePerson } from "./you-scene"

/** The picture's lines, each labelled "{Name}: …", with "Shared: …" between the two adults and "{Dependent}: …" after. */
export function spendSummary(
	adults: readonly ScenePerson[],
	lines: ReadonlyMap<string, readonly SceneLine[]>,
	dependents: readonly SceneDependent[],
	spending: string | null,
	balance: string | null,
): readonly string[] {
	const hasPartner = adults.some((person) => person.role === "partner")
	const shared = hasPartner ? (lines.get("shared") ?? []) : []
	return [
		...adults.flatMap((person, index) => [
			...(lines.get(person.id) ?? []).map((line) => `${person.name}: ${line.text}`),
			...(index === 0 ? shared.map((line) => `${W.shared}: ${line.text}`) : []),
		]),
		...dependents.flatMap((one) => (one.tag === null ? [] : [`${one.person.name}: ${one.tag}`])),
		...(spending === null ? [] : [spending]),
		...(balance === null ? [] : [balance]),
	]
}
