/** The fund steps of the Tax checklist, read from the same allowances year the focus shows. Pure. */
import type { ProjectionAllowances } from "../../contract"
import { allowanceName, SSF_LABEL } from "../../contract/allowance-labels"
import { bareLabelOf } from "../../edit/tax-labels"
import { isAboveZero } from "../../format"
import { filerOfRow } from "../allowances/returns"
import { STOP_WORDS } from "../allowances/words"
import type { PersonNames } from "../item-names"
import { returnLabel } from "../tax-settings/return-name"

/** One fund to top up, or one already full: the CLI's own figures, with its words for why it stopped. */
export interface FundStep {
	readonly kind: "fund"
	readonly key: string
	readonly name: string
	readonly person: string | null
	readonly state: "todo" | "done"
	readonly saving: string | null
	readonly extra: string
	readonly why: string
	readonly href: string
}

const HREF = "/optimize/allowances/"

/** The fund steps of one Return's year and that year's saving above zero, or null when it states none. */
export function fundSteps(
	data: ProjectionAllowances,
	filer: string | null,
	from: string,
	people: PersonNames,
	claimsHolder: string | null,
): { steps: FundStep[]; saving: string | null } {
	const ay = data.taxYears.find(
		(one) => (filer === null ? one.filer === undefined : one.filer === filer) && one.from === from,
	)
	if (ay === undefined) return { steps: [], saving: null }
	// A separate Return reads only its own filer's rows: the other spouse's funds belong to their Return.
	const rows = data.allowances.filter(
		(row) =>
			row.levy === ay.levy && row.from === ay.from && (filer === null || filerOfRow(row) === filer),
	)
	const filers = [
		...new Set(
			rows.flatMap((row) => {
				const named = filerOfRow(row)
				return named === null ? [] : [named]
			}),
		),
	]
	const many = filers.length > 1
	const steps = rows
		.filter(
			(row) =>
				bareLabelOf(row.label) !== SSF_LABEL &&
				[row.planned, row.extra, row.saving].some(isAboveZero),
		)
		.map((row): FundStep => {
			const state = isAboveZero(row.saving) ? "todo" : "done"
			const named = filerOfRow(row)
			return {
				kind: "fund",
				key: `fund:${row.label}`,
				name: allowanceName(bareLabelOf(row.label)),
				person:
					many && named !== null ? returnLabel(named, people, claimsHolder, filers).text : null,
				state,
				saving: state === "todo" ? row.saving : null,
				extra: row.extra,
				why: STOP_WORDS[row.stoppedBy],
				href: HREF,
			}
		})
	return { steps, saving: isAboveZero(ay.saving) ? ay.saving : null }
}
