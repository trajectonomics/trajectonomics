import type { IconName } from "../routes"

/** The sections of the Assumptions page that carry a heading. */
export type AssumptionSection = "prices" | "accounts" | "chance"

/** The icon each section's heading draws, from the navigation's own set. */
const SECTION_ICONS: Readonly<Record<AssumptionSection, IconName>> = {
	prices: "trending-up",
	accounts: "wallet",
	chance: "target",
}

/** The icon an Assumptions section's heading draws. The heading's word says the section, so the icon adds no tone. */
export function assumptionSectionIcon(section: AssumptionSection): IconName {
	return SECTION_ICONS[section]
}
