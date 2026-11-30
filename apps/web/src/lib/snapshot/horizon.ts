import type { ScenarioShow } from "../contract"
import type { PlanParams } from "./params"

/**
 * The horizon the projection-shaped reads end at (cli ADR-0090): `--horizon`, or, when the caller
 * took it from the household, the later of `--horizon` and the latest life end of the main plan's
 * holder and partner. A string comparison of the CLI's ISO dates, never arithmetic. Dependents do
 * not count, and a plan with no household keeps `--horizon`.
 */
export function horizonOf(params: PlanParams, show: ScenarioShow | null): string {
	if (params.horizonFrom !== "household" || show === null) return params.horizon
	const household = show.scenario.household
	if (household === null) return params.horizon
	const partners = new Set(
		household.people.filter((person) => person.role !== "dependent").map((person) => person.id),
	)
	return (household.lifeEnds ?? []).reduce((latest, end) => {
		if (!partners.has(end.person) || end.on === null) return latest
		if (end.on > latest) return end.on
		return latest
	}, params.horizon)
}
