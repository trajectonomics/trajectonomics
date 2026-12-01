/**
 * Your life's model (design PR 12 §3.5): the timeline from the CLI's stored answers, and the four step pictures drawn
 * from the stored answers and the CLI's figures only. Pure: no draft and no echo of a stop age is read here.
 */
import type { Snapshot } from "../../contract"
import type { SetupBody } from "../../edit/setup-edit"
import { type HavePanel, haveOf, spendOf } from "./life-panels"
import { lifeTimeline } from "./life-timeline"
import { hasIncome, isTaxed, setupPlan } from "./setup"
import type { SpendScene } from "./spend-scene"
import { storedStopDate } from "./stop-read"
import type { StopTimeline } from "./stop-timeline"
import { taxDraftsOf, taxModel } from "./tax"
import { type TaxFigure, taxFigure } from "./tax-figure"
import { planIncome, type WorkScene, workScene } from "./work-scene"
import { projectedAges, scenePeople } from "./you-scene"

/** Everything Your life draws: the timeline, which of the four panels exist, and each one's input. */
export interface LifeModel {
	readonly timeline: StopTimeline
	readonly stopped: boolean
	readonly work: WorkScene
	readonly spend: SpendScene | null
	readonly have: HavePanel | null
	readonly tax: TaxFigure | null
	readonly taxMissing: boolean
}

/** The stored answers and the CLI's figures, as Your life's picture. */
export function lifeModel(snapshot: Snapshot, body: SetupBody): LifeModel {
	const people = scenePeople(
		body.people,
		body.people,
		snapshot.params.asOf,
		projectedAges(snapshot),
	)
	const plan = setupPlan(snapshot)
	const tax = taxFigure(snapshot, taxModel(body, taxDraftsOf(body)))
	return {
		timeline: lifeTimeline(body, snapshot),
		stopped: storedStopDate(snapshot) !== null,
		work: workScene(
			people.filter((person) => person.role !== "dependent"),
			body.incomes,
			body.pot ?? [],
			planIncome(snapshot),
		),
		spend: spendOf(body, people, snapshot),
		have: haveOf(body, people, snapshot),
		tax,
		taxMissing: plan !== null && hasIncome(plan.document) && tax === null && !isTaxed(plan),
	}
}
