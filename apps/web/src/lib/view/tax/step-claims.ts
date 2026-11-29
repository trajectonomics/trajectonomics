/** The claim steps of the Tax checklist, one per group of the stored tax profile a plan mentions. Pure. */
import type { ScenarioShow } from "../../contract"
import { type GroupKey, PLACE } from "../tax-settings/groups"
import { notStated } from "../tax-settings/not-stated"

/** One claim, done when the plan states every class of its group. */
export interface ClaimStep {
	readonly kind: "claim"
	readonly key: `claim:${string}`
	readonly title: string
	readonly missing: readonly string[]
	readonly state: "todo" | "done"
	readonly href: "/settings/tax/"
}

/** The title of each claim group, in the order the page lists them. */
export const CLAIM_TITLES: Readonly<Record<Exclude<GroupKey, "filing">, string>> = {
	family: "Claim children and parents",
	insurance: "Claim insurance premiums",
	home: "Claim home loan interest",
	giving: "Claim donations",
	social: "Claim social security",
}

type Group = keyof typeof CLAIM_TITLES

/** The claim steps of one plan, or none when it has no tax profile or the other spouse's Return is on screen. */
export function claimSteps(
	shown: ScenarioShow["scenario"] | null,
	filer: string | null,
	claimsHolder: string | null,
): ClaimStep[] {
	if (shown === null) return []
	if (filer !== null && claimsHolder !== null && filer !== claimsHolder) return []
	const allowances = shown.taxAllowances
	if (allowances === undefined) return []
	const missing = notStated(allowances)
	const groups = new Set<Group>()
	for (const klass of [...allowances.stated, ...allowances.notStated]) {
		if (!Object.hasOwn(PLACE, klass)) continue
		const place = PLACE[klass as keyof typeof PLACE]
		if (place !== "flows" && Object.hasOwn(CLAIM_TITLES, place)) groups.add(place as Group)
	}
	return (Object.keys(CLAIM_TITLES) as Group[]).flatMap((group): ClaimStep[] => {
		if (!groups.has(group)) return []
		const labels = missing.filter((one) => one.place === group).map((one) => one.label)
		return [
			{
				kind: "claim",
				key: `claim:${group}`,
				title: CLAIM_TITLES[group],
				missing: labels,
				state: labels.length === 0 ? "done" : "todo",
				href: "/settings/tax/",
			},
		]
	})
}
