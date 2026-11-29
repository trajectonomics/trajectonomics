import type { Scenario } from "@trajectonomics/core/sim"
import { ThLevyIncomeLabel } from "@trajectonomics/core/tax/th"

export const DIGITAL_ASSET_NOTE: string =
	"traj models no exemption for digital-asset gains, and its 15% final rate is an assumption; check whether these gains are taxable."

/** A Tally label without its Filer suffix. */
function bare(label: string): string {
	const at = label.indexOf("@")
	return at < 0 ? label : label.slice(0, at)
}

/**
 * The sentence a tax year adds when the Levy tallies digital-asset income. The labels of a tax
 * input are the Flows the Levy reads: the CLI's Levy elects to include digital assets in the
 * regular brackets, so the unconfirmed 15% final rate is not named in `assumptions` and a reader
 * would otherwise take the figure for settled law.
 */
export function taxInputNotes(document: Scenario): string[] {
	const digital = ThLevyIncomeLabel.Section40_4DigitalAssets
	const used = (document.flows ?? []).some(
		(flow) => "label" in flow && typeof flow.label === "string" && bare(flow.label) === digital,
	)
	return used ? [DIGITAL_ASSET_NOTE] : []
}
