/** Your life's Spending and Have & owe panels (design PR 12 §3.5): drawn only when the plan has an answer. Pure. */
import type { Snapshot } from "../../contract"
import type { SetupBody } from "../../edit/setup-edit"
import { accountsView } from "./accounts"
import { displayName } from "./avatar"
import { haveAnswersOf } from "./have-read"
import { type HaveScene, haveScene } from "./have-scene"
import { hasOpenAccount } from "./setup"
import type { SpendAnswers } from "./spend"
import { costEndYears, planSpending } from "./spend-plan"
import { spendAnswersOf } from "./spend-read"
import { type SpendScene, spendScene } from "./spend-scene"
import { hasPartner } from "./tax-people"
import { holderOf, partnerOf } from "./you"
import type { ScenePerson } from "./you-scene"

/** The Have & owe panel: its picture and the adults it places. */
export interface HavePanel {
	readonly scene: HaveScene
	readonly people: readonly ScenePerson[]
}

/** Whether the answers name any stored cost: a matched category, a free row or a dependent's cost. */
function hasCost(answers: SpendAnswers): boolean {
	const named = (row: { readonly id: string | null }): boolean => row.id !== null
	return answers.categories.some(named) || answers.free.length > 0 || answers.dependents.some(named)
}

/** The Spending panel: null when the answers state no cost at all. */
export function spendOf(
	body: SetupBody,
	people: readonly ScenePerson[],
	snapshot: Snapshot,
): SpendScene | null {
	const answers = spendAnswersOf(body)
	return hasCost(answers)
		? spendScene(people, answers, costEndYears(snapshot), planSpending(snapshot))
		: null
}

/** The Have & owe panel: null without an open asset or liability Account. */
export function haveOf(
	body: SetupBody,
	people: readonly ScenePerson[],
	snapshot: Snapshot,
): HavePanel | null {
	if (!hasOpenAccount(snapshot)) return null
	const holder = holderOf(body.people)
	const partner = partnerOf(body.people)
	const scene = haveScene(
		haveAnswersOf(snapshot, body),
		accountsView(snapshot).total,
		false,
		hasPartner(body),
		{
			me: holder === null ? "" : displayName(holder),
			partner: partner === null ? "" : displayName(partner),
		},
	)
	return { scene, people: people.filter((person) => person.role !== "dependent") }
}
